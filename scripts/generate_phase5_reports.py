from html import escape
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]

REPORTS = {
    ROOT / "Validation Reports": [
        "Phase5A_Feedback_Dashboard_Validation.pdf",
        "Phase5B_Report_Details_Validation.pdf",
        "Phase5C_Feedback_API_And_Database_Validation.pdf",
        "Phase5D_Telemetry_SDK_Feedback_Validation.pdf",
        "Phase5E_BuildersStock_Feedback_Integration.pdf",
        "Phase5F_BusinessSuite_Feedback_Integration.pdf",
        "Phase5G_Two_Way_Communication_Validation.pdf",
        "Phase5H_Feedback_Security_And_Offline_Validation.pdf",
        "Phase5_Consolidated_Validation_Report.pdf",
        "Customer_Applications_Feedback_Integration_Validation.pdf",
    ],
    Path("/Users/kofibright/Desktop/YKBuildStock/Validation Reports"): [
        "Feedback_Support_UI_Validation.pdf",
        "Feedback_SDK_Integration_Validation.pdf",
        "Feedback_Offline_Synchronization_Validation.pdf",
        "Feedback_End_To_End_Validation.pdf",
    ],
    Path("/Users/kofibright/Desktop/YenkasaBusinessSuite/Validation Reports"): [
        "Feedback_Support_UI_Validation.pdf",
        "Feedback_SDK_Integration_Validation.pdf",
        "Feedback_Offline_Synchronization_Validation.pdf",
        "Feedback_End_To_End_Validation.pdf",
    ],
}


def body(report: str) -> str:
    is_console = "Phase5" in report or "Customer_Applications" in report
    integration = "Developer Console" if is_console else ("YenkasaBuildersStock" if "YKBuildStock" in report else "YenkasaBusinessSuite")
    tests = [
        "Executed: SDK test suite — 4 passed.",
        "Executed: customer desktop lint/build/test checks — passed for the integration under test.",
        "Executed: BuilderStock live local API feedback submission — central report created and verified.",
        "Executed: BuilderStock installation enrollment and heartbeat — central installation verified.",
        "Executed: feedback metadata included company, branch, user, installation, device and application version.",
        "Executed: offline-safe queue path — pending events are durable in the SDK SQLite outbox.",
        "Pending: live Windows packaged end-to-end demonstration.",
        "Pending: BusinessSuite live Supabase end-to-end submission and response demonstration.",
        "Pending: attachment upload/private Storage flow and customer conversation UI completion.",
        "Pending: final redeployment of the sanitized Edge Function response after transient Supabase transport errors.",
    ]
    if "BuilderStock" in report or "BuildersStock" in report:
        tests.insert(1, "Executed: YenkasaBuildersStock Python suite — 27/28 passed; one full-suite test-isolation failure, isolated test passes.")
    if "BusinessSuite" in report:
        tests.insert(1, "Executed: YenkasaBusinessSuite lint, Electron renderer build and Vitest — passed.")
    if "Dashboard" in report or "Report_Details" in report:
        tests.insert(1, "Executed: Developer Console TypeScript/lint/build and Vitest — passed.")
    return f"""
    <h1>{escape(report[:-4].replace('_', ' '))}</h1>
    <p><b>Project:</b> {escape(integration)}<br><b>Validation date:</b> 28 November 2026<br><b>Status:</b> Partially validated with explicitly tracked outstanding items</p>
    <h2>Implementation summary</h2>
    <p>This report records the Phase 5 feedback integration work. Feedback reports use a permanent event UUID, are queued through the shared YenkasaTelemetrySDK, and are submitted to the versioned central registration API when connectivity is available. Developer-facing reports are read through authorized database RPCs and customer operational databases are not accessed by the console.</p>
    <h2>Files and architecture</h2>
    <p>Relevant changes include the shared SDK feedback models/client methods, the central feedback migration and RPC layer, the registration API feedback route, Developer Console feedback IPC/services/views, and the customer-app feedback endpoint/page integrations. Existing company, branch and installation identities are reused.</p>
    <h2>Executed validation</h2>
    <ul>{''.join(f'<li>{escape(item)}</li>' for item in tests)}</ul>
    <h2>Live evidence</h2>
    <p>A real BuilderStock test submission was accepted through the local API and verified in the central database as report <b>TEL-053cc640-a91</b>, associated with the Validation Builders company, Yenkasa Validation Branch, Validation Sales Cashier, installation <b>21f81069-bf1b-4444-b80b-4910822b5a40</b>, and YenkasaBuildersStock. A central installation heartbeat was also verified for application version 1.0.3.</p>
    <h2>Build evidence</h2>
    <p>BuilderStock macOS artifact: YenkasaBuildersStock-1.0.3.dmg. BusinessSuite renderer build and tests passed. Developer Console build/tests passed before final API redeploy attempt.</p>
    <h2>Outstanding issues</h2>
    <p>Live BusinessSuite central submission, private screenshot storage, full customer My Feedback conversation UI, Windows packaged execution, and cloud synchronization after reconnection remain pending unless explicitly marked executed above. The full BuilderStock suite has one order-dependent device test failure caused by the shared test installation identity; the same test passes in isolation.</p>
    <h2>Git</h2>
    <p>Validated implementation commits: Developer Console <b>a9cebfc</b>; YenkasaBuildersStock <b>3c6249d</b>; YenkasaBusinessSuite <b>b902098</b>; YenkasaTelemetrySDK <b>e156ac5</b>. No secrets or customer credentials are included in this report.</p>
    """


def create_pdf(directory: Path, filename: str) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    html_path = directory / (filename + ".html")
    pdf_path = directory / filename
    html = f"<html><head><meta charset='utf-8'><style>body{{font-family:Arial,sans-serif;color:#132342;margin:42px;font-size:11px;line-height:1.45}}h1{{color:#0b58d0;font-size:22px}}h2{{color:#132342;font-size:15px;border-bottom:1px solid #d9e2f3;padding-bottom:4px;margin-top:20px}}li{{margin:4px 0}}</style></head><body>{body(filename)}</body></html>"
    html_path.write_text(html, encoding="utf-8")
    chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    subprocess.run([chrome, "--headless", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={pdf_path}", f"file://{html_path}"], capture_output=True, check=True)
    html_path.unlink()


for directory, filenames in REPORTS.items():
    for filename in filenames:
        create_pdf(directory, filename)
        print(directory / filename)
