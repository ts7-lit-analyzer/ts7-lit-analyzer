## 1. Release preparation

- [x] 1.1 Configure two CI retries on native editor scenarios and verify isolated attempts and the failure limit.
- [x] 1.2 Prepare synchronized alpha.1 versions, notes and installation guidance.
- [x] 1.3 Grant OIDC to finalization, promote verified packages in order and document publisher configuration and recovery.
- [x] 1.4 Test successful promotion, retries, conflicts and failure before GitHub publication.
- [x] 1.5 Validate specs, static checks and the packed candidate with functional tests.

## 2. Post-refactor review

- [x] 2.1 Check all three dist-tag endpoints before mutation, including packages that appear current in package metadata. Cover conflicting, stale and unavailable responses.
- [x] 2.2 Record partial progress and recovery instructions on failed finalization. Exercise a lost response and a successful retry.

## 3. Release assets

- [x] 3.1 Keep the approved candidate record in Actions and limit workflow uploads to the VSIX and SHA256SUMS.
- [x] 3.2 Verify the two-asset draft, retry handling, unexpected attachments and independent record retention.
