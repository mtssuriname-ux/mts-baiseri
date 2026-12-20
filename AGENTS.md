# Feni guide maintenance

For each request that changes a user-facing feature, label, permission or flow, update FENI.md in the same change before reporting completion. The app imports this Dutch Markdown file directly. Use the exact labels that people see. Include prerequisites, steps, confirmation and recovery where relevant. Avoid private or operational information.

Keep the heading format and stable topic identifiers. Add a data-guide marker to nested screens and a Guide button inside each new modal. Add useful safe targets in src/Guide.tsx for “Laat zien”. Never click or submit on behalf of the user. Update scripts/check-guide.mjs for new subflows. Test the guide on a narrow viewport and run npm run build. If a change has no visible impact, no guide rewrite is needed.

## Release delivery

For SukuFeni implementation tasks, ship verified changes to the production web app and provide a signed Android APK when the change affects Android, unless the owner asks for a local change or preview only. Apply required backward-compatible database migrations before rollout. Keep the existing Android app ID and signing certificate, increment the version code, and verify the live web release and the APK before reporting completion.
