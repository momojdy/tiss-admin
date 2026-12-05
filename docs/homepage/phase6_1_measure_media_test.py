import hashlib
import io
import unittest
from PIL import Image
from phase6_1_measure_media import PREFIX, verify_bytes, validate, measure


def fixture(fmt='JPEG', mime='image/jpeg', image=None, **kwargs):
    buf = io.BytesIO()
    (image or Image.new('RGB', (37, 23))).save(buf, format=fmt, **kwargs)
    data = buf.getvalue()
    tag = '"' + hashlib.md5(data, usedforsecurity=False).hexdigest() + '"'
    m = {'url': PREFIX + '20000000-0000-4000-8000-000000000001/goodies/products/test.jpg',
         'id': '90000000-0000-4000-8000-000000000001', 'version': 'fixture-v1',
         'etag': tag, 'size': str(len(data)), 'mime': mime}
    return m, data, tag


class MeasurementTests(unittest.TestCase):
    def test_supported_real_image_bytes(self):
        for fmt, mime in [('JPEG', 'image/jpeg'), ('PNG', 'image/png'), ('WEBP', 'image/webp')]:
            with self.subTest(fmt=fmt):
                m, data, tag = fixture(fmt, mime)
                out = verify_bytes(m, data, tag)
                self.assertEqual((out['width'], out['height']), (37, 23))
                self.assertEqual(out['object_version'], m['version'])
                self.assertEqual(out['sha256'], hashlib.sha256(data).hexdigest())

    def test_wrong_bytes_size_etag(self):
        m, data, tag = fixture()
        for wrong in (data[:-1], data + b'x', b'x' + data[1:]):
            with self.assertRaises(ValueError):
                verify_bytes(m, wrong, tag)
        with self.assertRaises(ValueError):
            verify_bytes(m, data, '0' * 32)
        with self.assertRaises(ValueError):
            validate({**m, 'etag': 'W/' + tag})

    def test_reject_external_private_or_traversal(self):
        m, _, _ = fixture()
        for url in ('https://example.invalid/a.jpg', m['url'].replace('/public/', '/sign/'), m['url'] + '?token=x', m['url'].replace('products/', '../'), m['url'].replace('products/', '%2e%2e/'), m['url'].replace('goodies/', 'other/')):
            with self.subTest(url=url), self.assertRaises(ValueError):
                validate({**m, 'url': url})

    def test_reject_wrong_type_and_oversized_metadata(self):
        m, data, tag = fixture()
        with self.assertRaises(ValueError):
            verify_bytes({**m, 'mime': 'image/png'}, data, tag)
        with self.assertRaises(ValueError):
            validate({**m, 'size': 10485761})

    def test_reject_wrong_orientation(self):
        im = Image.new('RGB', (37, 23))
        exif = im.getexif()
        exif[274] = 6
        m, data, tag = fixture(image=im, exif=exif)
        with self.assertRaises(ValueError):
            verify_bytes(m, data, tag)

    def test_fetch_checks_origin_status_and_etag(self):
        m, data, tag = fixture()
        class Response(io.BytesIO):
            status = 200
            headers = {'ETag': tag}
            def geturl(self):
                return m['url']
        class Opener:
            def open(self, request, timeout):
                assert request.get_header('If-match') == tag
                assert timeout == 15
                return Response(data)
        self.assertEqual(measure(m, Opener())['width'], 37)
        Response.status = 206
        with self.assertRaises(ValueError):
            measure(m, Opener())
        Response.status = 200
        Response.headers = {'ETag': '0' * 32}
        with self.assertRaises(ValueError):
            measure(m, Opener())


if __name__ == '__main__':
    unittest.main()
