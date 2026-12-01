class TelemetryError(Exception):
    """Base SDK error."""


class TelemetryConfigurationError(TelemetryError):
    pass


class TelemetryTransportError(TelemetryError):
    pass


class TelemetryPermanentError(TelemetryError):
    pass
