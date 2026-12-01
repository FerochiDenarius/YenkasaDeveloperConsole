import unittest

from yenkasa_telemetry import detect_device_information


class DeviceInformationTests(unittest.TestCase):
    def test_detection_returns_stable_shape_and_redacts_network_identifiers_from_telemetry(self):
        device = detect_device_information("1.2.3", "installation-test")
        self.assertEqual(device.installation_id, "installation-test")
        self.assertEqual(device.application_version, "1.2.3")
        self.assertNotIn("mac_address", device.telemetry_record())
        self.assertNotIn("local_ip_address", device.telemetry_record())


if __name__ == "__main__":
    unittest.main()
