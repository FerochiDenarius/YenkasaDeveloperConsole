from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'Validation Reports'
REFERENCE = ROOT / 'uiPages/Yenkasa Installations Dashboard.png'
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBlue', parent=styles['Title'], fontSize=18, leading=22, textColor=colors.HexColor('#071b52')))
styles.add(ParagraphStyle(name='SectionBlue', parent=styles['Heading2'], fontSize=12, leading=15, textColor=colors.HexColor('#2348bb'), spaceBefore=10, spaceAfter=5))
styles.add(ParagraphStyle(name='BodyCompact', parent=styles['BodyText'], fontSize=8.4, leading=11))
styles.add(ParagraphStyle(name='Small', parent=styles['BodyText'], fontSize=7.5, leading=9.5))

def p(value, style='BodyCompact'):
    return Paragraph(value, styles[style])

def write_report(filename, title, implementation, tests, outstanding):
    rows = [[p(cell, 'Small') for cell in row] for row in [['Test', 'Expected / actual', 'Status'], *tests]]
    table = Table(rows, colWidths=[42 * mm, 114 * mm, 20 * mm], repeatRows=1)
    table.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#eef3fc')), ('GRID', (0, 0), (-1, -1), .3, colors.HexColor('#dbe4f2')), ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 5), ('RIGHTPADDING', (0, 0), (-1, -1), 5)]))
    story = [p(title, 'TitleBlue'), p(f'Validation date: 28 November 2026 · Project: {ROOT}', 'Small'), Spacer(1, 5), p(implementation), p('Validation results', 'SectionBlue'), table, p('Evidence and outstanding items', 'SectionBlue'), p(outstanding), p('Git reference', 'SectionBlue'), p('Developer Console checkpoint: 08c28c0 (pushed to origin/main). Customer application device-detection commits: BuildersStock 9da8afb; BusinessSuite 83916cd. SDK device service: 215e7b9 (local; no SDK remote supplied).')]
    if REFERENCE.exists():
        story += [p('Supplied UI reference used for the compact table layout (not a fabricated live-data screenshot).'), Image(str(REFERENCE), width=175 * mm, height=98 * mm)]
    SimpleDocTemplate(str(REPORTS / filename), pagesize=A4, rightMargin=14 * mm, leftMargin=14 * mm, topMargin=12 * mm, bottomMargin=12 * mm).build(story)

base = [
    ['Electron TypeScript validation', 'npm run lint completed successfully.', 'PASS'],
    ['Automated tests', '2 Developer Console tests passed.', 'PASS'],
    ['Production build', 'electron-vite build completed successfully.', 'PASS'],
    ['Deno API validation', 'Registration Edge Function type-check passed.', 'PASS'],
]
write_report('Phase4A_Installations_Dashboard_Validation.pdf', 'Phase 4A — Installations & Devices Dashboard', 'Implemented the database-backed Installations & Devices page with six summary cards, database-side search/filter/pagination, connectivity/update status labels, compact table rows and responsive layout. Manual registration is not added to the Developer Console.', base + [['Live Supabase dashboard query', 'Migration 0004 has not been deployed because project credentials were not supplied.', 'PENDING']], 'The reference image is included as design evidence. Empty, loading and error states are implemented; live populated statistics remain pending Supabase deployment.')
write_report('Phase4B_Device_Details_Validation.pdf', 'Phase 4B — Individual Device Details', 'Implemented View Device navigation and a read-only details view showing device, company/application, heartbeat, activity and diagnostic counts from the protected developer_installation_details RPC.', base + [['Details RPC with live records', 'Function is defined and protected; live result validation is pending deployment.', 'PENDING']], 'No remote device-control or deactivation action was introduced. The UI reports Unknown when central data is unavailable.')
write_report('Phase4C_Device_Metadata_Synchronization_Validation.pdf', 'Phase 4C — Device Metadata Synchronization', 'Extended the central registry with hostname, operating system, OS version, architecture, activation status and metadata timestamps. The enrollment endpoint accepts approved metadata, while raw MAC/IP remain local in customer applications.', [['Customer application detection', 'Both customer applications passed isolated owner-authorized detection/save/duplicate tests.', 'PASS'], ['UUID persistence', 'Repeated local reads returned the same installation UUID in both applications.', 'PASS'], ['Central metadata delivery', 'Requires deployed API and installed SDK dependency in packaged hosts.', 'PENDING']], 'Customer application commits were pushed separately. Actual SDK enrollment from both production apps is still pending and is not claimed as passed.')
write_report('Phase4D_Heartbeat_And_Version_Monitoring_Validation.pdf', 'Phase 4D — Heartbeat and Version Monitoring', 'Added bounded heartbeat history storage, heartbeat writes in the registration API, 60-minute Recently Seen/Not Recently Seen classification, and semantic numeric version comparison in the dashboard RPC.', [['Version comparison implementation', 'SQL comparison strips non-numeric prefixes and compares integer arrays; live database test pending.', 'PENDING'], ['Heartbeat API type-check', 'Deno type-check passed.', 'PASS'], ['Heartbeat delivery', 'Requires Supabase deployment and isolated installation credentials.', 'PENDING']], 'No installation is marked online solely in the UI; status is derived from server timestamps. Retention cleanup and live heartbeat tests remain outstanding.')
write_report('Phase4E_Installations_End_To_End_Validation.pdf', 'Phase 4E — Installations End-to-End Validation', 'The local source workflow is ready for customer detection → local activation → SDK queue → central registration → Developer Console retrieval. The two customer apps and console remain separate repositories.', [['Local customer activation', 'Passed isolated backend save and duplicate prevention in both customer apps.', 'PASS'], ['Console retrieval', 'Console service and RPC are implemented; live retrieval pending deployment.', 'PENDING'], ['Offline reconnect', 'SDK queue tests pass; production app integration and central reconnect remain pending.', 'PENDING']], 'The complete live demonstration requested in Phase 4 could not be truthfully executed without the dedicated Supabase deployment and real enrollment credentials.')
write_report('Phase4_Consolidated_Validation_Report.pdf', 'Phase 4 — Installations & Devices Consolidated Validation', 'Phase 4 implementation checkpoint completed for the Developer Console UI, protected services, central migration/API foundation, and customer-side automatic detection. The work is not marked fully complete because live Supabase synchronization and packaged cross-platform end-to-end tests remain outstanding.', base + [['Device dashboard source', 'Committed as 08c28c0 and pushed.', 'PASS'], ['BuildersStock integration', 'Committed 9da8afb and pushed.', 'PASS'], ['BusinessSuite integration', 'Committed 83916cd and pushed.', 'PASS'], ['Live central synchronization', 'Credentials/deployment unavailable.', 'PENDING'], ['Windows/macOS packaged end-to-end', 'Not executed in this checkpoint.', 'PENDING']], 'Outstanding issues are explicitly tracked: deploy migrations 0003/0004 and Edge Function, issue enrollment credentials, run live isolated records, validate packaged SDK installation, and capture live dashboard/device-details screenshots.')
