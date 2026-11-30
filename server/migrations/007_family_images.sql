ALTER TABLE family_members
  ADD COLUMN image_bytes bytea,
  ADD COLUMN image_type text CHECK (image_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD COLUMN image_version uuid,
  ADD CHECK (octet_length(image_bytes) BETWEEN 1 AND 5242880),
  ADD CHECK ((image_bytes IS NULL AND image_type IS NULL AND image_version IS NULL)
          OR (image_bytes IS NOT NULL AND image_type IS NOT NULL AND image_version IS NOT NULL));

ALTER TABLE family_photos
  ADD COLUMN image_bytes bytea,
  ADD COLUMN image_type text CHECK (image_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD COLUMN image_version uuid,
  ADD CHECK (octet_length(image_bytes) BETWEEN 1 AND 5242880),
  ADD CHECK ((image_bytes IS NULL AND image_type IS NULL AND image_version IS NULL)
          OR (image_bytes IS NOT NULL AND image_type IS NOT NULL AND image_version IS NOT NULL));
