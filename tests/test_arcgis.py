import unittest

from backend.routes.library import Location
from backend.services.assessment import Property


class ArcStorage(unittest.TestCase):
    def test_temporary_data_rejected(self):
        for extra in (dict(place_id="esri"), dict(city="provider"), dict(latitude=42),
                      dict(coordinates="10,20"), dict(imagery="image"), dict(token="key")):
            with self.assertRaises(ValueError):
                Location(arcgis=True, manual=False, **extra)

    def test_report(self):
        for status in ("ArcGIS marker confirmed", "ArcGIS adjusted marker confirmed"):
            info = Property(address="Independent", location_status=status)
            self.assertEqual(set(info.model_dump()), {"address", "location_status"})
            with self.assertRaises(ValueError):
                Property(address="", location_status=status, coordinates="12,34")

    def test_manual(self):
        self.assertEqual(Location(coordinates="12,34").model_dump()["coordinates"], "12,34")
        for value in ("91,23", "1,181", "nan,1", "12"):
            with self.assertRaises(ValueError):
                Location(coordinates=value)
