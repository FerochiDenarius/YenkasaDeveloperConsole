from __future__ import annotations

import platform
import socket
import uuid
from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class DeviceInformation:
    """Non-secret device metadata for local activation and installation telemetry.

    MAC and local IP are deliberately available to the host application for local
    device records, but are not included in the SDK telemetry payload by default.
    """

    installation_id: str
    hostname: str
    operating_system: str
    operating_system_version: str
    architecture: str
    network_interface: str
    mac_address: str
    local_ip_address: str
    application_version: str

    def local_record(self) -> dict[str, Any]:
        return asdict(self)

    def telemetry_record(self, company_id: str | None = None, branch_id: str | None = None) -> dict[str, Any]:
        record: dict[str, Any] = {
            "installation_id": self.installation_id,
            "hostname": self.hostname,
            "operating_system": self.operating_system,
            "operating_system_version": self.operating_system_version,
            "architecture": self.architecture,
            "application_version": self.application_version,
        }
        if company_id:
            record["company_id"] = company_id
        if branch_id:
            record["branch_id"] = branch_id
        return record


def _default_route_ip() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # UDP connect does not send a packet; it asks the OS which interface
        # would be used for the default route.
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "Not Available"
    finally:
        sock.close()


def _fallback_mac() -> str:
    value = uuid.getnode()
    if value <= 0 or (value >> 40) & 1:
        return "Not Available"
    return ":".join(f"{(value >> shift) & 0xFF:02X}" for shift in range(40, -1, -8))


def detect_device_information(application_version: str, installation_id: str | None = None) -> DeviceInformation:
    """Detect device metadata without shell commands or administrator access.

    psutil is optional. When present it selects the first non-loopback interface
    carrying the default-route address and obtains its MAC address. The standard
    library fallback still returns hostname, OS, version, architecture and IP.
    """

    hostname = socket.gethostname() or "Not Available"
    local_ip = _default_route_ip()
    interface = "Not Available"
    mac = "Not Available"
    try:
        import psutil  # type: ignore

        addresses = psutil.net_if_addrs()
        stats = psutil.net_if_stats()
        for name, values in addresses.items():
            if not stats.get(name) or not stats[name].isup:
                continue
            ips = [item.address for item in values if item.family == socket.AF_INET]
            if local_ip in ips or (local_ip == "Not Available" and ips):
                interface = name
                for item in values:
                    if getattr(item, "family", None) == getattr(psutil, "AF_LINK", object()):
                        mac = item.address or "Not Available"
                break
    except ImportError:
        pass
    if mac == "Not Available":
        mac = _fallback_mac()
    return DeviceInformation(
        installation_id=installation_id or str(uuid.uuid4()),
        hostname=hostname,
        operating_system=platform.system() or "Not Available",
        operating_system_version=platform.version() or platform.release() or "Not Available",
        architecture=platform.machine() or "Not Available",
        network_interface=interface,
        mac_address=mac,
        local_ip_address=local_ip,
        application_version=application_version or "Not Available",
    )
