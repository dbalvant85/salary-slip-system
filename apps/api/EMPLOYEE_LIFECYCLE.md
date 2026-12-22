# Employee Master API – Lifecycle and concurrency

## Update employee
`PUT /api/employees/{id}`

Requires the full editable master payload plus `baseVersion` from the latest employee read. The API updates only when the stored row_version matches baseVersion. A stale version returns HTTP 409 with currentVersion. This prevents silent overwrite of another Administrator edit.

## Retire or release employee
`POST /api/employees/{id}/lifecycle`

Body:
```json
{
  "baseVersion": 1,
  "status": "RETIRED",
  "effectiveDate": "2038-05-31",
  "reason": "Retirement"
}
```

Allowed status values: RETIRED or RELEASED. A reason and valid effective date are mandatory. Employee rows are retained; they are not deleted.

## Current safeguards and limitations
- All endpoints require the configured Worker ADMIN_API_TOKEN.
- Updates use optimistic row-version checking.
- Employee lifecycle changes are audited.
- Sevarth ID remains unique.
- Department and employee order are validated by database constraints.

This is not yet the final production security design. The shared Administrator PIN/OTP authentication, session/token issuance, effective-dated pay/bank/pension history endpoints, automatic retirement-date enforcement and full API integration tests are still pending. Do not use real employee data until these controls are implemented and deployment has been reviewed.
