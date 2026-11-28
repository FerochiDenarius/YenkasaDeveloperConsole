# Cross-platform architecture decision

YenkasaDeveloperConsole shares one React/TypeScript business layer and one dedicated Supabase project across Windows, macOS, Android and iOS.

## Current desktop target

- Electron hosts the React renderer on Windows and macOS.
- Supabase authentication and database calls remain behind the trusted desktop main-process bridge.
- OS credential storage is accessed through a platform adapter; the renderer never receives database passwords or service-role keys.

## Planned mobile target

Capacitor will wrap the same React renderer for private developer builds on Android and iOS. Mobile is intentionally prepared but not implemented in Phase 2.

Planned module boundaries:

- `src/shared`: types, validation, dashboard statistics and business rules.
- `src/main`: Electron adapters and IPC only; no dashboard business logic belongs here.
- `src/renderer`: responsive React pages and shared UI.
- `src/platform`: future adapters for secure storage, notifications, file access and native lifecycle events.
- `src/services`: future Supabase/database services usable by desktop and mobile.

The current dashboard service is already isolated in `src/main/dashboard.ts` and shared contracts are in `src/shared/dashboard.ts`. Before mobile implementation, the Supabase service should move into `src/services` and receive a platform-neutral secure-session adapter.

## Private mobile installation

No Play Store or App Store distribution is planned.

Android:

1. Add Capacitor Android to the workspace after the desktop dashboard is validated.
2. Run the React production build and `npx cap sync android`.
3. Open the Android project in Android Studio.
4. Build a debug or signed APK with `./gradlew assembleDebug` or `./gradlew assembleRelease`.
5. Install directly with `adb install path/to/app-debug.apk`.

iOS:

1. Add Capacitor iOS after the desktop dashboard is validated.
2. Run the React production build and `npx cap sync ios`.
3. Open the project in Xcode.
4. Select a personal Apple ID development team and a connected test device.
5. Use Xcode signing to install directly on the device. A free personal Apple ID provisioning profile is subject to Apple’s current development limits.

Both mobile builds must use the same Supabase project, Auth policies, RLS policies and shared services. No mobile database, PostgreSQL password or service-role key is permitted.

## Responsive navigation

Desktop keeps the compact permanent sidebar. Mobile will use a navigation drawer or bottom navigation at a responsive breakpoint; pages and data services will remain shared.
