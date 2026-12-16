# Supabase public root CA

Source: https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt

Linked from the official Supabase connection documentation. This is a public trust certificate, not a private key or credential.

SHA-256 fingerprint: 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA

Valid until: Apr 26 10:56:53 2031 GMT

Use DATABASE_URL parameters sslmode=verify-full and sslrootcert=server/certs/supabase-ca.crt from the repository root. Docker copies this directory into the runtime.
