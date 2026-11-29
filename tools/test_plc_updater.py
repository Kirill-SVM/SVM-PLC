import importlib.machinery
import importlib.util
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


loader = importlib.machinery.SourceFileLoader("plc_updater", str(Path(__file__).with_name("PLC Updater.pyw")))
spec = importlib.util.spec_from_loader(loader.name, loader)
updater = importlib.util.module_from_spec(spec)
loader.exec_module(updater)


def firmware_image(version):
    header = bytearray(24)
    header[0] = 0xE9
    header[1] = 1
    payload = b"SVM PLC Control " + version.encode() + b"\x00" + b"\x00".join(updater.FIRMWARE_MARKERS)
    image = header + struct.pack("<II", 0x3F400000, len(payload)) + payload
    checksum = 0xEF
    for byte in payload:
        checksum ^= byte
    image.extend(bytes(15 - len(image) % 16))
    image.append(checksum)
    return bytes(image)


def filesystem_image(layout, version):
    size = updater.PARTITION_LAYOUTS[layout]["filesystem"][1]
    data = bytearray(size)
    data[8:16] = b"littlefs"
    struct.pack_into("<III", data, 20, 0x20001, 4096, size // 4096)
    marker = b'{"version":"' + version.encode() + b'"} plc_control_esp32.html'
    data[128:128 + len(marker)] = marker
    return bytes(data)


def partition_response(layout):
    return {"success": True, "partitions": {
        name: {"offset": offset, "size": size}
        for name, (offset, size) in updater.PARTITION_LAYOUTS[layout].items()
    }}


class PartitionCompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.fw1 = root / "fw1.bin"
        self.fw2 = root / "fw2.bin"
        self.fs1 = root / "fs1.bin"
        self.fs2 = root / "fs2.bin"
        self.fw1.write_bytes(firmware_image("V1.0.7"))
        self.fw2.write_bytes(firmware_image("V2.0.0"))
        self.fs1.write_bytes(filesystem_image("V1", "V1.0.7"))
        self.fs2.write_bytes(filesystem_image("V2", "V2.0.0"))

    def test_matched_layouts_are_allowed(self):
        for layout, fw, fs in (("V1", self.fw1, self.fs1), ("V2", self.fw2, self.fs2)):
            with self.subTest(layout=layout), patch.object(updater, "http_json", return_value=partition_response(layout)):
                self.assertEqual(updater.check_update_compatibility("device", str(fw), str(fs)), "")

    def test_missing_endpoint_assumes_v1_only(self):
        missing = updater.HTTPStatusError(404, "/api/partitions")
        def legacy_response(_ip, path, *_args):
            if path == "/api/partitions":
                raise missing
            return {"esp32_info": {}}
        with patch.object(updater, "http_json", side_effect=legacy_response):
            self.assertEqual(updater.read_partition_layout("device"), ("V1", False))
            self.assertEqual(updater.check_update_compatibility("device", str(self.fw1), str(self.fs1)), "")
            self.assertIn("V2", updater.check_update_compatibility("device", str(self.fw2), None))
            self.assertIn("filesystem", updater.check_update_compatibility("device", None, str(self.fs2)))

    def test_newer_firmware_without_endpoint_does_not_assume_v1(self):
        for version in ("V2.0.0", "V3.0.0"):
            def response(_ip, path, *_args):
                if path == "/api/partitions":
                    raise updater.HTTPStatusError(404, path)
                return {"esp32_info": {"firmware_version": version}}
            with self.subTest(version=version), patch.object(updater, "http_json", side_effect=response), \
                    patch.object(updater, "upload") as upload:
                self.assertEqual(updater.read_partition_layout("device"), ("Unknown", False))
                ok, message = updater.update_unit("device", None, str(self.fs1), do_restart=False)
                self.assertFalse(ok)
                self.assertIn("unknown partition", message)
                upload.assert_not_called()

    def test_missing_endpoint_with_unavailable_device_info_blocks_upload(self):
        def response(_ip, path, *_args):
            if path == "/api/partitions":
                raise updater.HTTPStatusError(404, path)
            raise OSError("device info unavailable")
        with patch.object(updater, "http_json", side_effect=response), \
                patch.object(updater, "upload") as upload:
            ok, message = updater.update_unit("device", str(self.fw1), None, do_restart=False)
            self.assertFalse(ok)
            self.assertIn("device info unavailable", message)
            upload.assert_not_called()

    def test_mismatch_and_unknown_table_never_upload(self):
        unknown = partition_response("V2")
        unknown["partitions"]["ota_1"]["offset"] += 0x10000
        for response, fw, fs in ((partition_response("V1"), self.fw2, self.fs1),
                                 (partition_response("V2"), self.fw2, self.fs1),
                                 (unknown, self.fw2, self.fs2)):
            with self.subTest(response=response, fw=fw, fs=fs), \
                    patch.object(updater, "http_json", return_value=response), \
                    patch.object(updater, "upload") as upload:
                ok, _message = updater.update_unit("device", str(fw), str(fs), do_restart=False)
                self.assertFalse(ok)
                upload.assert_not_called()

    def test_errors_are_not_treated_as_missing_endpoint(self):
        for response in (updater.HTTPStatusError(500, "/api/partitions"),
                         OSError("timeout"), {"success": True, "partitions": None}):
            with self.subTest(response=response), patch.object(
                    updater, "http_json", side_effect=response if isinstance(response, Exception) else None,
                    return_value=response):
                self.assertIn("could not check", updater.check_update_compatibility("device", str(self.fw1), None))

    def test_rejects_bad_image_and_oversized_v1_firmware(self):
        self.fw1.write_bytes(self.fw1.read_bytes() + bytes(0x140000))
        with patch.object(updater, "http_json", return_value=partition_response("V1")):
            self.assertIn("too large", updater.check_update_compatibility("device", str(self.fw1), None))
        self.fs2.write_bytes(filesystem_image("V2", "V1.0.7"))
        self.assertIn("version indicates", updater.filesystem_file_info(str(self.fs2))[1])


if __name__ == "__main__":
    unittest.main()
