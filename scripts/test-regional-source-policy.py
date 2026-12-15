import unittest
from importlib.machinery import SourceFileLoader
from pathlib import Path
p=SourceFileLoader("source_policy",str(Path(__file__).with_name("regional-source-policy.py"))).load_module()

class RegionalSourcePolicyTest(unittest.TestCase):
    def test_limit(self):
        cap=2*1024**3
        self.assertFalse(p.exceeds_cap(None,cap))
        self.assertFalse(p.exceeds_cap(cap,cap))
        self.assertTrue(p.exceeds_cap(cap+1,cap))
    def test_redirect_length_is_not_source_length(self):
        self.assertIsNone(p.final_content_length("HTTP/1.1 302 Found\r\nContent-Length: 42\r\n\r\nHTTP/2 200\r\nTransfer-Encoding: chunked\r\n"))
        self.assertEqual(p.final_content_length("HTTP/1.1 302 Found\r\nContent-Length: 42\r\n\r\nHTTP/2 200\r\ncontent-length: 3000000000\r\n"),3000000000)
    def test_expected_deferral_only_for_size(self):
        self.assertEqual(p.download_status(63),p.SOURCE_TOO_LARGE)
        for status in (0,22,23,28,56):
            self.assertEqual(p.download_status(status),status)
    def test_transient_source_failures_remain_distinct_from_validation(self):
        for status in (5,6,7,18,28,52,55,56,92):
            self.assertEqual(p.source_failure(status),p.SOURCE_TEMPORARILY_UNAVAILABLE)
        for status in (0,1,22,23,60):
            self.assertEqual(p.source_failure(status),status)
        self.assertEqual(p.source_failure(63),p.SOURCE_TOO_LARGE)
if __name__=="__main__":unittest.main()
