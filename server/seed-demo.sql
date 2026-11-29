-- Stable IDs and insert-only conflicts preserve edits on later runs.
INSERT INTO users (id, role, name, email) VALUES
  ('10000000-0000-4000-8000-000000000001', 'admin', 'Demo Admin', 'admin@smaransaathi.demo'),
  ('10000000-0000-4000-8000-000000000002', 'caregiver', 'Ananya Rao', 'caregiver@smaransaathi.demo')
ON CONFLICT (id) DO NOTHING;

INSERT INTO patients (
  id, name, preferred_name, age, gender, city, timezone, preferred_language, additional_languages,
  caregiver_notes, speaking_style, speaking_pace, response_length, address_style, favorite_topics,
  text_size, voice_speed, reduced_animation
) VALUES (
  '20000000-0000-4000-8000-000000000001', 'Meenakshi Subramanian', 'Meena Paati', 72, 'Female',
  'Chennai, India', 'Asia/Kolkata', 'Tamil', ARRAY['English']::patient_language[],
  'Understands basic English. Daughter: Kavitha. Son: Arjun.', 'Warm, gentle, patient, respectful, and familiar',
  'Slow', 'Short', 'Use “Meena Paati” with an affectionate and respectful tone.',
  'Family, old Tamil songs, gardening, cooking, temple festivals, memories of Chennai', 'Large', 'Slow', true
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO caregiver_patient_assignments (caregiver_id, patient_id) VALUES
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001')
ON CONFLICT (caregiver_id, patient_id) DO NOTHING;

INSERT INTO family_members (id, patient_id, name, relationship, preferred_name) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Kavitha', 'Daughter', 'Kavitha'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'Arjun', 'Son', 'Arjun')
ON CONFLICT (id) DO NOTHING;

INSERT INTO family_photos (id, patient_id, family_member_id, category, caption, details) VALUES (
  '31000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001', 'Everyday Moments', 'Tea in the garden',
  'In this fictional demo, Kavitha joined Meena Paati for tea in the garden.'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO routines (id, patient_id, scheduled_time, title, category, display_order) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '07:00', 'Wake up & freshen up', 'Custom', 1),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '07:30', 'Morning tea', 'Meals', 2),
  ('40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '08:30', 'Breakfast', 'Meals', 3),
  ('40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '10:00', 'Gardening', 'Activities', 4),
  ('40000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', '12:30', 'Lunch', 'Meals', 5),
  ('40000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', '14:00', 'Rest', 'Rest', 6),
  ('40000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000001', '16:00', 'Tea & family time', 'Family', 7),
  ('40000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000001', '18:00', 'Evening walk', 'Activities', 8),
  ('40000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000001', '19:30', 'Dinner', 'Meals', 9),
  ('40000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000001', '21:00', 'Relax & bedtime routine', 'Rest', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO reminders (id, patient_id, scheduled_time, title, category, description) VALUES
  ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '08:30', 'Breakfast', 'Meals', 'Good morning, Meena Paati! It’s time for breakfast.'),
  ('50000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '11:00', 'A glass of water', 'Hydration', 'Shall we have a glass of water together?')
ON CONFLICT (id) DO NOTHING;

INSERT INTO reminders (id, patient_id, scheduled_time, title, category, description, voice_enabled) VALUES (
  '50000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001',
  '16:00', 'Afternoon tea', 'Meals', 'Would you like to sit down for a cup of tea?', true
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO activities (id, name, category, description) VALUES
  ('pictures', 'Picture Matching', 'Picture matching', 'Find pairs of familiar pictures.'),
  ('story', 'Story Completion', 'Stories', 'Choose what happens next in a short story.'),
  ('objects', 'Everyday Objects', 'Everyday objects', 'Explore familiar things and how people use them.'),
  ('recall', 'Gentle Recall', 'Familiar topics', 'Take a moment with a familiar topic.')
ON CONFLICT (id) DO NOTHING;

INSERT INTO patient_activities (patient_id, activity_id)
SELECT '20000000-0000-4000-8000-000000000001', id FROM activities WHERE id IN ('pictures', 'story', 'objects', 'recall')
ON CONFLICT (patient_id, activity_id) DO NOTHING;

INSERT INTO patient_activity_preferences (patient_id) VALUES ('20000000-0000-4000-8000-000000000001')
ON CONFLICT (patient_id) DO NOTHING;

INSERT INTO stories (id, title, content, category, language, minutes, illustration) VALUES
  ('60000000-0000-4000-8000-000000000001', 'மல்லிகை மலர்ந்த காலை',
$story$காலை நேரம். மழை ஓய்ந்திருந்தது. வீட்டின் வாசலில் ஒரு சிறிய மல்லிகைச் செடி இருந்தது. அதன் இலைகளில் தண்ணீர்த் துளிகள் மின்னின.

செல்வி ஒரு கோப்பை தேநீருடன் வாசலுக்கு வந்தாள். மல்லிகைச் செடியில் இரண்டு வெள்ளைப் பூக்கள் மலர்ந்திருந்தன. அவள் செடியின் அருகில் அமர்ந்தாள். பூக்களின் மணம் மெதுவாகக் காற்றில் பரவியது.

ஒரு சிட்டுக்குருவி சுவரின் மீது வந்தமர்ந்தது. அது சிறிது நேரம் சுற்றிப் பார்த்தது. பிறகு மண்ணில் இறங்கி இரண்டு அடிகள் துள்ளியது. செல்வி அசையாமல் இருந்தாள். குருவி தன் போக்கில் நடந்துவிட்டு பறந்தது.

வாசலுக்கு அருகே ஒரு காலியான மண் கிண்ணம் இருந்தது. செல்வி அதில் கொஞ்சம் தண்ணீர் ஊற்றினாள். கிண்ணத்தை நிழலில் வைத்தாள். பிறகு தன் நாற்காலியில் மீண்டும் அமர்ந்தாள்.

சூரிய ஒளி வாசலில் படர்ந்தது. காற்றில் இலைகள் மெதுவாக அசைந்தன. செல்வி தேநீரைப் பருகினாள். அவள் எழுந்து போக அவசரப்படவில்லை. அந்தக் காலை, மல்லிகையின் மணத்தோடு அமைதியாகத் தொடர்ந்தது.$story$,
  'Nature & Gardens', 'Tamil', 3, true),
  ('60000000-0000-4000-8000-000000000002', 'Two Paper Boats',
$story$After the rain, a little puddle lay beside the front step. A child sat by the door with a square of paper. Her aunt pulled up a chair beside her. “Would you like to fold a boat?” she asked.

They folded the paper together. The first boat leaned a little to one side, so the child called it the sleepy boat. The second boat had a wide, flat bottom. They carried both outside, one in each hand.

The sleepy boat drifted toward a leaf. The wide boat stayed close to the step. The child blew across the water, very softly. The two boats turned until their pointed ends were facing each other.

“Perhaps they’re saying hello,” her aunt said. The child smiled and whispered hello back.

When the puddle grew still, they lifted the boats onto the step to dry. The aunt brought out two stools, and they sat together in the fresh air. They left the leaf just where it was.$story$,
  'Family-themed Fiction', 'English', 2, true),
  ('60000000-0000-4000-8000-000000000003', 'The Lantern by the Courtyard',
$story$One evening a small lane was getting ready for a festival. The sun had dropped behind the rooftops. A few people were sweeping their front steps. A shopkeeper was closing his shutters slowly, stopping to greet each person who passed. At the end of the lane stood a house with a wide courtyard and a wooden bench.

At that house, Mira set a small lantern by the doorway. It was made of paper with a simple pattern of leaves. She had cut the leaves from green paper and pasted them on one by one. One leaf pointed in a different direction from the others. She liked the way it looked, as if it had turned toward a patch of sunlight.

Mira took a shallow bowl of flower petals outside. She made a circle on the courtyard floor. When there were a few petals left, she scattered them beside the circle. A neighbour paused at the doorway. “Would you like a chair?” Mira asked. He said he would enjoy sitting for a little while. She brought another chair out and placed it beside the bench.

They sat without saying much. Somewhere down the lane, someone was making tea. The warm smell of cardamom drifted from an open window. A bicycle went by. Its rider rang the bell once to greet a friend, then rolled around the corner. The evening became quiet again.

Soon another neighbour arrived with a small plate of sweets. She put it on the bench and sat down with them. Each person took a piece. Mira poured water from a jug into three cups. The cups were different colours, and each person chose the one they liked.

When the sky grew darker, the lantern cast a soft patch of light on the floor. One of the paper leaves made a small shadow on the wall. Mira could see the leaf that pointed a different way. It moved a little whenever the evening air came through the doorway.

The neighbours shared a few words about the cool weather and the smell of fresh tea. Between their words were long, comfortable pauses. A cat walked along the far wall and sat where the last bit of daylight touched the bricks. No one called to it. After a while it stood up, stretched, and slipped away.

The three neighbours stayed until the lane was nearly empty. They folded the spare chair and brought the cups inside. Mira left the petals on the floor for the morning. She took one last look across the courtyard. The lantern gave enough light to see the step, the bench, and the circle of petals. That was enough for the evening.$story$,
  'Festivals & Culture', 'English', 6, true)
ON CONFLICT (id) DO NOTHING;
