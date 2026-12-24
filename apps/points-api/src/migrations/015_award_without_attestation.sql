-- An accepted report from outside a scan has no attestation. Its award names the wallet alone.
ALTER TABLE scan_points ALTER COLUMN attestation_id DROP NOT NULL;
ALTER TABLE scan_points ADD CONSTRAINT scan_points_attestation CHECK (kind = 'finding' OR attestation_id IS NOT NULL);
