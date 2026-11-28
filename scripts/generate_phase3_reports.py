from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / "Validation Reports"
SDK_ROOT = Path("/Users/kofibright/Desktop/YenkasaTelemetrySDK")

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="TitleBlue", parent=styles["Title"], fontSize=18, leading=22, textColor=colors.HexColor("#071b52"), spaceAfter=5))
styles.add(ParagraphStyle(name="SectionBlue", parent=styles["Heading2"], fontSize=12, leading=15, textColor=colors.HexColor("#2348bb"), spaceBefore=10, spaceAfter=5))
styles.add(ParagraphStyle(name="BodyCompact", parent=styles["BodyText"], fontSize=8.6, leading=11))
styles.add(ParagraphStyle(name="Small", parent=styles["BodyText"], fontSize=7.6, leading=9.5, textColor=colors.HexColor("#52617c")))


def p(value: str, style: str = "BodyCompact") -> Paragraph:
    return Paragraph(value, styles[style])


def table(rows):
    rendered = [[p(cell, "Small") for cell in row] for row in rows]
    result = Table(rendered, colWidths=[42 * mm, 112 * mm, 22 * mm], repeatRows=1)
    result.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3fc")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#1e3e92")),
        ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#dbe4f2")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))
    return result


def write_report(filename: str, title: str, scope: str, implementation: str, tests, outstanding: str):
    story = [
        p(title, "TitleBlue"),
        p(f"Validation date: 28 November 2026 · Independent project: {ROOT}", "Small"),
        Spacer(1, 5),
        p(implementation),
        p("Scope and implementation", "SectionBlue"),
        p(scope),
        p("Executed validation", "SectionBlue"),
        table([["Test", "Expected / actual", "Status"], *tests]),
        p("Security and delivery notes", "SectionBlue"),
        p(outstanding),
        p("Git references", "SectionBlue"),
        p("Developer Console registry checkpoint: 59e5ee5 (pushed to origin/main). SDK checkpoints: e223178 and 35f94c1 (local repository; no GitHub remote has been provided)."),
    ]
    SimpleDocTemplate(str(REPORTS / filename), pagesize=A4, rightMargin=15 * mm, leftMargin=15 * mm, topMargin=13 * mm, bottomMargin=13 * mm).build(story)


sdk_tests = [
    ["Offline queue persistence", "3 unittest cases passed; events survive restart and duplicate event IDs are ignored.", "PASS"],
    ["Credential storage", "Round-trip passed; secret value was not present in the credential file contents.", "PASS"],
    ["Enrollment guard", "Missing enrollment token is rejected before a network request.", "PASS"],
    ["Python syntax", "compileall passed with Python 3.9.", "PASS"],
    ["Wheel build", "Local build isolation could not obtain setuptools because this environment has no package index; no SDK code failure was observed.", "PENDING"],
    ["Live API delivery", "Pending deployment of the Edge Function and dedicated Supabase project.", "PENDING"],
]
write_report(
    "Phase3C_Telemetry_SDK_Validation.pdf",
    "Yenkasa Telemetry SDK — Phase 3C Validation",
    "The separate SDK at /Users/kofibright/Desktop/YenkasaTelemetrySDK provides a standard-library Python package with identity models, enrollment, installation-scoped authorization, durable SQLite queueing, retries with jitter, idempotency keys, feedback/error contracts and heartbeat helpers. It does not depend on a customer business database and does not contain a Supabase service-role key.",
    "IMPLEMENTED AND LOCALLY VALIDATED. The SDK is intentionally independent from YenkasaBuildersStock, YenkasaBusinessSuite and the Developer Console UI. The default file credential store is a restricted-permission development fallback; production hosts must provide an OS keychain adapter.",
    sdk_tests,
    "The central Edge Function type-checks successfully with Deno. Live enrollment, credential revocation, rate limiting and central synchronization remain pending until Supabase is configured and deployed. The SDK does not claim live delivery from local queue tests.",
)

registry_tests = [
    ["Edge Function type-check", "deno check supabase/functions/registration-api/index.ts completed successfully.", "PASS"],
    ["Registry migration review", "0003 defines company applications, enrollment token hashes, installation credentials, heartbeats, events, telemetry and RLS.", "PASS"],
    ["Enrollment endpoint", "Implemented with application-scoped token validation, central identity creation and installation credential issuance; live request pending.", "PENDING"],
    ["Telemetry endpoint", "Implemented with bearer credential validation and event-id idempotency; live request pending.", "PENDING"],
    ["Supabase execution", "No dedicated Supabase credentials were available in this run.", "PENDING"],
]
write_report(
    "Phase3B_Central_Registration_API_Validation.pdf",
    "Yenkasa Developer Console — Phase 3B Central Registration API Validation",
    "Migration 0003 and the versioned registration-api Edge Function establish the central registry boundary. Customer applications submit through the API and never receive a service-role key. Enrollment issues installation-scoped credentials; telemetry is authenticated, size-limited and idempotent.",
    "IMPLEMENTED LOCALLY; LIVE DEPLOYMENT PENDING. The API foundation is ready for deployment after the dedicated Supabase project is configured.",
    registry_tests,
    "The API currently needs production deployment and live isolated test records before enrollment, revoked credentials, rate limiting and cross-company authorization can be marked passed. Deployment was not simulated.",
)

ui_tests = [
    ["Companies page build", "Registered Companies route and actual data service compile with the desktop application.", "PASS"],
    ["Company statistics", "Database-side paginated RPC is defined; live result accuracy pending migration execution.", "PENDING"],
    ["Search/filter/pagination", "UI controls and service contract are present; live query validation pending.", "PENDING"],
    ["Company details tabs", "Details page and tabs remain to be implemented in the next UI checkpoint.", "PENDING"],
]
write_report(
    "Phase3A_Registered_Companies_UI_Validation.pdf",
    "Yenkasa Developer Console — Phase 3A Registered Companies UI Validation",
    "The Companies route uses the existing compact navy/blue design system and calls the protected companies service rather than using sample records. The migration defines database-side aggregation and pagination through developer_companies_page.",
    "PARTIALLY IMPLEMENTED. The list foundation is present; the dedicated Company Details page and full live-data validation are still outstanding.",
    ui_tests,
    "No company records or statistics are fabricated. The supplied installations UI reference is retained as an untracked design asset and was not modified.",
)

for filename, title in [
    ("Phase3D_BuildersStock_Registration_Integration.pdf", "YenkasaBuildersStock — Phase 3D Registration Integration"),
    ("Phase3E_BusinessSuite_Registration_Integration.pdf", "YenkasaBusinessSuite — Phase 3E Registration Integration"),
]:
    write_report(filename, title, "Integration has not started. Both customer applications were inspected read-only to preserve their business database, offline sync and authentication workflows.", "PENDING BY DESIGN. The reusable SDK and central API must pass independent live validation before customer applications are changed.", [["Repository isolation", "Customer repositories remain separate from the SDK and Developer Console.", "PASS"], ["SDK integration", "Not started; no customer source files were modified in this checkpoint.", "PENDING"], ["Packaged validation", "Not executed for this integration checkpoint.", "PENDING"]], "The next checkpoint will add asynchronous registration, installation identity and heartbeat integration without changing customer operational data synchronization.")

write_report(
    "Phase3F_Registration_Security_And_Offline_Validation.pdf",
    "Yenkasa Registration — Phase 3F Security and Offline Validation",
    "The design separates customer business databases from the Developer Database. Installation credentials are stored as hashes centrally, event IDs provide idempotency, and the SDK persists pending events in SQLite across restarts.",
    "PARTIALLY VALIDATED LOCALLY. Offline queue and local security behavior are tested; live authorization and central outage tests remain pending.",
    [["Secret handling", "No service-role key or PostgreSQL password is bundled in the SDK or Electron renderer.", "PASS"], ["Offline queue", "Pending events persist across client recreation.", "PASS"], ["Idempotency", "Duplicate local event IDs are ignored; central duplicate handling is implemented but live pending.", "PASS"], ["Live credential revocation", "Requires deployed Supabase API and isolated records.", "PENDING"], ["Central outage", "Requires packaged customer-app integration.", "PENDING"]],
    "Do not mark live registration, rate limiting, revocation or cross-company authorization as complete until the dedicated Supabase project is supplied and deployed.",
)

write_report(
    "Phase3_Consolidated_Validation_Report.pdf",
    "Yenkasa Developer Console — Phase 3 Consolidated Validation",
    "Phase 3 established separate central registry and SDK foundations. The Developer Console migration and Edge Function are isolated from customer operational databases. The SDK is a separate local Git repository and is ready for versioned remote publication when its GitHub remote is supplied.",
    "CHECKPOINT COMPLETE FOR SDK FOUNDATION; FULL PHASE 3 NOT YET COMPLETE. The next required work is live central API validation, Company Details UI, and only then integration into YenkasaBuildersStock and YenkasaBusinessSuite.",
    [["SDK unit tests", "3 tests passed.", "PASS"], ["API type-check", "Deno check passed.", "PASS"], ["Registry migration", "Reviewed and committed locally/pushed with Developer Console.", "PASS"], ["Live Supabase validation", "Credentials/deployment unavailable.", "PENDING"], ["Customer application integration", "Intentionally not started.", "PENDING"], ["Device detection", "Queued after SDK/API checkpoint per instruction.", "PENDING"]],
    "Outstanding: live Supabase deployment, central API tests, Company Details UI, customer SDK integration, packaged Windows validation, and the automatic device detection work requested for both customer applications.",
)

print(f"Generated reports in {REPORTS}")
