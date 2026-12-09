import unittest
from importlib.machinery import SourceFileLoader
from pathlib import Path
m=SourceFileLoader("scope",str(Path(__file__).with_name("prune-airport-infrastructure.py"))).load_module()
def row(id,code,scheduled,kind="small_airport"):
    return {"id":str(id),"ident":code,"icao_code":code,"gps_code":code,"name":code,"latitude_deg":"48","longitude_deg":"9","type":kind,"scheduled_service":scheduled}
class ScopeTest(unittest.TestCase):
    def test_scheduled_small_and_unscheduled_large(self):
        ids,codes=m.catalogue([row(1,"AAAA","yes"),row(2,"BBBB","no","large_airport"),row(3,"CCCC","")])
        self.assertEqual(m.classification("OA-1",ids,codes),"scheduled")
        self.assertEqual(m.classification("AAAA",ids,codes),"scheduled")
        self.assertEqual(m.classification("OA-2",ids,codes),"non-scheduled")
        self.assertEqual(m.classification("BBBB",ids,codes),"non-scheduled")
        self.assertEqual(m.classification("CCCC",ids,codes),"unknown")
        self.assertEqual(m.classification("OA-99",ids,codes),"unknown")
    def test_ambiguous_code_never_removed(self):
        ids,codes=m.catalogue([row(1,"AAAA","yes"),row(2,"AAAA","no")])
        self.assertEqual(m.classification("AAAA",ids,codes),"unknown")
        self.assertEqual(m.classification("OA-2",ids,codes),"non-scheduled")
if __name__=="__main__":unittest.main()
