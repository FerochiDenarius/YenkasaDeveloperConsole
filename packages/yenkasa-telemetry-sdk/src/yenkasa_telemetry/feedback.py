from .client import TelemetryClient
from .models import FeedbackEvent, FeedbackMessage, FeedbackAttachment

def submit_feedback(client: TelemetryClient, event: FeedbackEvent) -> str:
    return client.submit_feedback(event)

def submit_bug_report(client: TelemetryClient, event: FeedbackEvent) -> str:
    return client.submit_bug_report(event)

def submit_feature_request(client: TelemetryClient, event: FeedbackEvent) -> str:
    return client.submit_feature_request(event)

def reply_to_feedback(client: TelemetryClient, message: FeedbackMessage) -> str:
    return client.reply_to_feedback(message)

def upload_feedback_attachment(client: TelemetryClient, attachment: FeedbackAttachment) -> str:
    return client.upload_feedback_attachment(attachment)
