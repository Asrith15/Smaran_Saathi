ALTER TABLE family_members ADD COLUMN photo_ref text;
ALTER TABLE family_photos ADD COLUMN photo_ref text;

UPDATE users SET email = 'admin@smaransaathi.demo'
WHERE id = '10000000-0000-4000-8000-000000000001' AND email = 'admin@example.com';

UPDATE users SET email = 'caregiver@smaransaathi.demo'
WHERE id = '10000000-0000-4000-8000-000000000002' AND email = 'ananya@example.com';
