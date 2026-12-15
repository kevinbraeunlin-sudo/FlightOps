"""Expected source-size deferrals for bounded airport extraction."""
import re

SOURCE_TOO_LARGE = 75
CURL_MAX_FILESIZE = 63
SOURCE_TEMPORARILY_UNAVAILABLE = 76
# DNS/connect/timeouts/interrupted network transfers; not HTTP 404,
# certificate errors, disk writes, geometry errors or validation failures.
TRANSIENT_CURL = frozenset((5, 6, 7, 18, 28, 52, 55, 56, 92))

def final_content_length(headers):
    # curl -L -I can return multiple HTTP response blocks. Only the final
    # response describes the actual source; a redirect length is not its size.
    blocks = re.split(r"(?m)(?=^HTTP/)", headers.replace("\r\n", "\n"))
    final = blocks[-1]
    matches = re.findall(r"^content-length:\s*(\d+)\s*$", final, re.I | re.M)
    return int(matches[-1]) if matches else None

def exceeds_cap(size, cap):
    return size is not None and size > cap

def download_status(curl_status):
    return SOURCE_TOO_LARGE if curl_status == CURL_MAX_FILESIZE else curl_status


def source_failure(curl_status):
    if curl_status == CURL_MAX_FILESIZE:
        return SOURCE_TOO_LARGE
    return SOURCE_TEMPORARILY_UNAVAILABLE if curl_status in TRANSIENT_CURL else curl_status
