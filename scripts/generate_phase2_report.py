from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / "Validation Reports"
OUTPUT = REPORTS / "Phase2_Developer_Dashboard_Validation.pdf"

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="TitleBlue", parent=styles["Title"], fontSize=20, textColor=colors.HexColor("#071b52"), spaceAfter=5))
styles.add(ParagraphStyle(name="SectionBlue", parent=styles["Heading2"], fontSize=13, textColor=colors.HexColor("#2348bb"), spaceBefore=14, spaceAfter=6))
styles.add(ParagraphStyle(name="Small", parent=styles["BodyText"], fontSize=8.5, leading=11, textColor=colors.HexColor("#52617c")))
styles.add(ParagraphStyle(name="BodyCompact", parent=styles["BodyText"], fontSize=9, leading=12))

def p(text, style="BodyCompact"):
    return Paragraph(text, styles[style])

story = [
    p("Yenkasa Developer Console — Phase 2 Dashboard Validation", "TitleBlue"),
    p("Validation date: 28 November 2026 · Independent project: /Users/kofibright/Desktop/YenkasaDeveloperConsole", "Small"),
    Spacer(1, 5),
    p("<b>IMPLEMENTED FOUNDATION.</b> The dashboard shell, protected dashboard service, database migration/RLS foundation and responsive desktop UI are implemented. Live Supabase data validation remains pending until the dedicated project is configured and migration 0002 is executed.", "BodyCompact"),
    p("1. Scope implemented", "SectionBlue"),
    p("<b>Dashboard shell:</b> dark navy sidebar, management/feedback/administration navigation, developer account/logout and Coming Soon routing for future modules.<br/><b>Dashboard UI:</b> application and date filters, refresh state, six summary cards, trend line chart, report distribution doughnut chart, recent reports, registered applications and top companies.<br/><b>Data service:</b> main-process Supabase service calls developer_dashboard_data only after active developer authorization.<br/><b>Cross-platform:</b> Electron remains the Windows/macOS host; Capacitor is documented for future private Android APK and Xcode-installed iOS builds using shared React/TypeScript services."),
    p("2. Files and database changes", "SectionBlue"),
    p("src/renderer/App.tsx — dashboard shell, navigation, filters, charts, report/application/company sections and empty/error states.<br/>src/renderer/styles.css — compact responsive layout and mobile-ready breakpoint.<br/>src/main/dashboard.ts — authorized dashboard service.<br/>src/shared/dashboard.ts — shared contracts and filters.<br/>supabase/migrations/0002_dashboard_foundation.sql — registered companies, branches, installations, versions, feedback reports, notifications, indexes, RLS and dashboard RPC.<br/>docs/CROSS_PLATFORM_ARCHITECTURE.md — Electron/Capacitor architecture and direct mobile installation procedures."),
    p("3. Security controls", "SectionBlue"),
    p("Dashboard IPC requires an authenticated session; the main-process service verifies an active developer_profiles row. Database tables use UUID identifiers, foreign keys, indexes and RLS policies. No service-role key, PostgreSQL password or authentication token is bundled in the renderer. Diagnostic text is rendered as React text, not executable HTML. Logout clears the in-memory user and encrypted session file."),
    p("4. Executed validation", "SectionBlue"),
]

data = [
    [p("Test", "Small"), p("Expected / actual", "Small"), p("Status", "Small")],
    [p("TypeScript validation"), p("npm run lint completed with no type errors"), p("PASS")],
    [p("Production build"), p("Electron Vite emitted main, preload and renderer bundles"), p("PASS")],
    [p("Unit tests"), p("2 tests passed in src/shared/validation.test.ts"), p("PASS")],
    [p("macOS packaged build"), p("DMG and ZIP produced; unsigned local-test build"), p("PASS")],
    [p("macOS launch/render"), p("Packaged app launched; configuration modal rendered; screenshot captured below"), p("PASS")],
    [p("Live dashboard query"), p("Dedicated Supabase credentials and migration execution were not available in this run"), p("PENDING")],
    [p("Windows package"), p("Windows environment unavailable in this run"), p("PENDING")],
]
table = Table(data, colWidths=[42*mm, 112*mm, 22*mm], repeatRows=1)
table.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef3fc")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#1e3e92")),
    ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#dbe4f2")), ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ("TEXTCOLOR", (2, 1), (2, 5), colors.HexColor("#168052")), ("TEXTCOLOR", (2, 6), (2, -1), colors.HexColor("#9a6719")),
]))
story.append(table)
story += [p("5. Screenshot evidence", "SectionBlue"), p("The corrected packaged macOS application rendered the Phase 1 configuration screen. This confirms the Phase 2 build preserves the protected login/configuration entry flow. The dashboard will load after a valid authorized developer session and live dashboard RPC are configured."), Image(str(REPORTS / "Phase2_Developer_Dashboard_Screenshot.png"), width=175*mm, height=99*mm), PageBreak(), p("6. Outstanding work", "SectionBlue"), p("Run migration 0002 in the dedicated Supabase project and validate real aggregate queries with isolated records. Validate authorized and unauthorized Supabase Auth accounts against live RLS policies. Validate Windows NSIS build and launch on Windows 10/11. Implement later feedback ingestion, registered companies, installations and diagnostics pages after their UI references are provided. Implement Capacitor Android/iOS wrappers after desktop core validation; no mobile interface work was started in this phase."), p("7. Git status", "SectionBlue"), p("Phase 2 changes are prepared in the independent repository. The final commit reference is recorded after report generation and working-tree verification." )]

doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, rightMargin=16*mm, leftMargin=16*mm, topMargin=14*mm, bottomMargin=14*mm)
doc.build(story)
print(OUTPUT)
