"""Read-only Wantiss image evidence tool; never writes Supabase or releases a listing.
Run with Python 3 and Pillow 12.3.0 in a trusted operator environment.
Input: JSON from an authoritative storage/source join (url,id,version,etag,size,mime).
After measuring, re-read that join and require identical object ID/version/ETag,
source URL, ownership, public bucket and size before any separate reviewed write.
"""
import hashlib
import io
import json
import re
import sys
import urllib.request
import warnings
from uuid import UUID

from PIL import Image

PREFIX = 'https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/'
MAX_BYTES = 10 * 1024 * 1024  # observed listing-photos bucket limit
MAX_PIXELS = 40_000_000       # conservative operator decoder resource bound
FORMATS = {'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WEBP'}


def md5_tag(value):
    if not isinstance(value, str) or not re.fullmatch(r'"?[0-9a-fA-F]{32}"?', value):
        raise ValueError('Unsupported or weak storage ETag')
    if value.startswith('"') != value.endswith('"'):
        raise ValueError('Unbalanced storage ETag')
    return value.strip('"').lower()


def validate(m, feature="goodies"):
    if not isinstance(m, dict) or set(m) != {'url', 'id', 'version', 'etag', 'size', 'mime'}:
        raise ValueError('Expected exact authoritative metadata shape')
    if not isinstance(m['id'], str) or str(UUID(m['id'])) != m['id']:
        raise ValueError('Invalid object identity')
    if not isinstance(m['version'], str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', m['version']):
        raise ValueError('Invalid object version')
    url = m['url']
    if not isinstance(url, str) or not url.startswith(PREFIX) or len(url) > 2048:
        raise ValueError('Only exact public listing object URLs are accepted')
    parts = url[len(PREFIX):].split('/')
    if len(parts) < 3 or str(UUID(parts[0])) != parts[0] or any(
        not re.fullmatch(r'[A-Za-z0-9_.-]+', p) or p in ('.', '..') for p in parts
    ):
        raise ValueError('Invalid business-owned object path')
    if feature == 'goodies':
        valid_path = parts[1] == 'goodies'
    elif feature == 'stayz':
        valid_path = (len(parts) == 4 and str(UUID(parts[1])) == parts[1] and parts[2] == 'photos'
                      and re.fullmatch(r'[A-Za-z0-9_.-]+[.](jpg|jpeg|png|webp)', parts[3]))
    else:
        valid_path = False
    if not valid_path:
        raise ValueError('Unexpected listing photo path')
    if m['mime'] not in FORMATS or type(m['size']) not in (int, str) or not re.fullmatch(r'[1-9][0-9]{0,7}', str(m['size'])) or int(m['size']) > MAX_BYTES:
        raise ValueError('Invalid storage MIME or byte size')
    return md5_tag(m['etag']), int(m['size'])


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('Storage redirect refused')


def verify_bytes(m, data, response_etag, feature="goodies"):
    tag, size = validate(m, feature)
    if len(data) != size or md5_tag(response_etag) != tag or hashlib.md5(data, usedforsecurity=False).hexdigest() != tag:
        raise ValueError('Bytes do not match authoritative storage size/ETag')
    with warnings.catch_warnings():
        warnings.simplefilter('error', Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data), formats=list(FORMATS.values())) as im:
            width, height = im.size
            if im.format != FORMATS[m['mime']] or not (1 <= width <= 100000 and 1 <= height <= 100000) or width * height > MAX_PIXELS:
                raise ValueError('Invalid image format or dimensions')
            im.verify()
        with Image.open(io.BytesIO(data), formats=list(FORMATS.values())) as im:
            if getattr(im, 'n_frames', 1) != 1 or im.getexif().get(274, 1) != 1:
                raise ValueError('Animation or non-normal orientation requires separate review')
            im.load()  # verify full decode, not just a header
    return {'object_id': m['id'], 'object_version': m['version'], 'etag': m['etag'],
            'width': width, 'height': height, 'sha256': hashlib.sha256(data).hexdigest()}


def measure(m, opener=None, feature="goodies"):
    tag, size = validate(m, feature)
    request = urllib.request.Request(m['url'], headers={'If-Match': '"' + tag + '"', 'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'})
    opener = opener or urllib.request.build_opener(NoRedirect())
    with opener.open(request, timeout=15) as response:
        if response.status != 200 or response.geturl() != m['url'] or response.headers.get('Content-Encoding', 'identity').lower() != 'identity':
            raise ValueError('Unexpected storage response')
        data = response.read(size + 1)
        return verify_bytes(m, data, response.headers.get('ETag'), feature)


if __name__ == '__main__':
    try:
        if sys.argv[1:] not in ([], ['--stayz']):
            raise ValueError('Unexpected measurement option')
        feature = 'stayz' if sys.argv[1:] else 'goodies'
        print(json.dumps(measure(json.load(sys.stdin), feature=feature), sort_keys=True))
    except Exception as error:
        # No object URL, credentials or metadata in an error log.
        print('Measurement refused: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
