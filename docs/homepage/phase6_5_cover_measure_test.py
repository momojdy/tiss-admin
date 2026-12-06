import unittest

from phase6_1_measure_media import PREFIX, verify_bytes, validate
from phase6_1_measure_media_test import fixture


class StayzMeasurementTests(unittest.TestCase):
    def test_exact_stayz_path_uses_existing_verified_byte_decoder(self):
        source, data, tag = fixture()
        source['url'] = PREFIX + (
            '20000000-0000-4000-8000-000000000001/'
            '10000000-0000-4000-8000-000000000001/photos/stay.jpg'
        )
        self.assertEqual(verify_bytes(source, data, tag, 'stayz')['width'], 37)
        with self.assertRaises(ValueError):
            validate(source)

    def test_rejects_cross_feature_external_and_nested_paths(self):
        source, data, tag = fixture()
        valid = PREFIX + (
            '20000000-0000-4000-8000-000000000001/'
            '10000000-0000-4000-8000-000000000001/photos/stay.jpg'
        )
        for bad in (source['url'], valid.replace('/photos/', '/photos/.. /'),
                    valid.replace('supabase.co', 'supabase.co.invalid'), valid + '?fake=1'):
            with self.subTest(path=bad), self.assertRaises(ValueError):
                verify_bytes({**source, 'url': bad}, data, tag, 'stayz')
        with self.assertRaises(ValueError):
            verify_bytes({**source, 'url': valid}, data + b'x', tag, 'stayz')


if __name__ == '__main__':
    unittest.main()
