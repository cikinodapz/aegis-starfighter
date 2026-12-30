-- Run once on databases created before the camera column (schema.sql already has it for new ones):
-- npx wrangler d1 execute aegis-starfigter-db --remote --file=migrations/003_camera.sql
ALTER TABLE events ADD COLUMN camera TEXT DEFAULT '';
