-- Keep fixture IDs so rerunning the import also preserves removed listings.
INSERT INTO public.listings (
  id, owner_id, title, category, subcategory, price, negotiable, condition, district,
  payment, description, photo_path, created_at, is_example
)
SELECT fixture.id, fixture.owner_id, fixture.title, fixture.category, fixture.subcategory, fixture.price,
  fixture.negotiable, fixture.condition, fixture.district, fixture.payment, fixture.description,
  'example-photos/' || fixture.photo_key || '/' || fixture.id || '.webp', fixture.created_at, true
FROM public.discovery_test_listings fixture
JOIN neon_auth."user" account ON account.id::text = fixture.owner_id
WHERE fixture.batch = 'discovery-v1' AND fixture.public_demo
ON CONFLICT (id) DO NOTHING;
