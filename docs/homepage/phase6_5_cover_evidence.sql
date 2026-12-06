-- Read-only input for phase6_1_measure_media.py --stayz.
-- Set LOCAL wantiss.stayz_cover_listing to the reviewed property UUID first.
select to_jsonb(source)
from wantiss_discovery_private.stayz_cover_source(
  nullif(current_setting('wantiss.stayz_cover_listing',true),'')::uuid
) source;
