-- gus-272: what is served with a dish, and how it tastes, name a source only
-- when that source says so.
--
-- THE DEFECT
-- ----------
-- The backfill 0079 gave 37 "Served with" entries and 38 taste profiles a
-- source and a quote. Each one was read again on 2026-12-29 against the saved
-- text of its source. Most of the quotes say nothing about the statement: the
-- "source" for flatbread with doner kebab is "~185 g uncooked", the one for
-- mirchi ka salan is a list of meat cuts. For ten entries the named text does not
-- mention the thing at all.
--
-- WHAT CHANGES
-- ------------
--   34 entries under "Served with":
--     20 keep their source and get the sentence that says it;
--     10 get another source that the page already cites, with its sentence;
--     4 have no source in our texts and are now "Unverified".
--     "Essential" stays only where the source says so. Ten labels say no more
--     than the source does (jasmine rice becomes rice).
--   36 taste profiles:
--     25 name a source that does not describe the taste. The words stay, the
--     source goes, and the profile is "Unverified".
--     11 name a source that does. They keep it and lose the words it does
--     not support. No word is added.
--     Paella valenciana loses "smoky": its source says the wood is chosen
--     because it gives little smoke.
--
-- WHAT IT LEAVES ALONE
-- --------------------
-- Greek salad with moussaka (gus-265), lemon on paella (gus-271), beer and
-- wine and the taste of pizza Margherita (gus-269) are corrected there. The
-- taste of Chongqing hot pot is right as it is. Entries that never named a
-- source are not touched. No entry and no profile is added or deleted; live gets
-- two source rows that it does not have yet.
--
-- The seed file packages/db/src/seed-data/spectrum.ts gets the same values,
-- and a new database that got the old ones from 0079 is corrected here too.
--
-- Rollback: db/migrations/rollback/gus-272-table-and-taste-sources.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
  v_bad     text;
  v_live    boolean;
BEGIN
  -- o = as it is on live today, n = as it should be.
  CREATE TEMP TABLE gus272_acc_o (slug text PRIMARY KEY, id uuid, dish_id uuid, role text, label text, frequency text, region_note text, evidence_status text, source_id uuid, locator text, scope_note text) ON COMMIT DROP;
  INSERT INTO gus272_acc_o VALUES
    ('adobo-filipino', 'adaa8420-10e3-46ef-93af-90e80aa415ca', 'e188d7e0-ead3-421b-9ac3-b9086e028042', 'carrier', 'Steamed white rice', 'essential', NULL, 'likely', '76047f8f-b70e-5a4b-bf36-9a2501e68271', 'Whether it''s eaten with rice, pandesal or just on its own, there is nothing like our very own Adobo,', 'Corroborated by verified depth bundle (philstar-adobo-google-doodle).'),
    ('aloo-gobi', '2e6ff6d1-b0cd-4657-9fc3-3cd5acb27663', '6d15c70e-e2be-453d-9ebf-1eb49e86cc53', 'carrier', 'Roti', 'essential', NULL, 'likely', '0b50da33-05a0-5125-85ed-3e7dc9702ff7', 'Punjabi kitchens are just as enthusiastic as Bengalis in their celebration of the cauliflower. … best savoured rolled up in soft rotis slathered with homemade ghee.', 'Corroborated by verified depth bundle (s01-scroll-cauliflower-india).'),
    ('american-fried-rice', 'd718bd76-8016-4389-a3f7-0a246717448d', 'df1bb0c6-0742-41de-96c1-2003a371a99b', 'side', 'Fried egg', 'essential', NULL, 'likely', 'fc0f59c0-06fb-5e31-b6ad-c589da9d8696', 'If you''re not frying chicken and you don''t want to heat the oil just for the hot dogs, just heat the hot dogs up however you like: blanch, bake, grill or pan fry.', 'Corroborated by verified depth bundle (s04-hotthai-kitchen-american-fried-rice).'),
    ('arroz-con-pollo', '5d05b987-e1cc-4402-91d8-712ad5ab95d1', '38287f48-3619-4e1b-84ed-77ccdd2a64dd', 'condiment', 'Salsa criolla', 'essential', 'Peru', 'likely', '5f223046-735d-5658-bd85-fda46b877665', 'Salsa criolla relish (optional) … Prepare the salsa criolla by mixing the julienned red onion, finely chopped limo chili pepper, parsley, olive oil, lime juice and salt.', 'Corroborated by verified depth bundle (s05-eatperu-arroz).'),
    ('ayam-pansuh', 'a832d7e4-59c0-4e0d-a668-b86965b3fb8e', '22af9e21-2502-453f-b4b5-51c3a63d451b', 'carrier', 'Steamed rice', 'essential', NULL, 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19', 'A student from Swinburne University, Melbourne, Australia, Goldie Yang, 26, who had stayed at Kerin’s homestay previously said she loved the dish after trying it even for the first time.', 'Corroborated by verified depth bundle (s01-malaymail-ayam-pansuh).'),
    ('baba-ganoush', '0f1a401e-f81d-439c-b313-954651d4a5d0', 'f44a3802-641f-456c-a367-ba3aa7a2556e', 'carrier', 'Warm pita bread', 'essential', NULL, 'likely', '608bf5bf-903b-5c2c-b20d-b4d865a5a11e', 'First, the food itself, which generally appears as an appetizer or side dish.', 'Corroborated by verified depth bundle (s01-grammarphobia-baba).'),
    ('babi-guling', 'fb7f4a4b-3b4c-4ebf-97e6-57355b306a70', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'side', 'Lawar', 'essential', 'Bali', 'likely', '20ad7cb7-778e-534c-840a-c3719ffc088f', 'When serving, first remove the crisp skin with a strong carving knife, then loosen meat from the bones and cut into even dice or slices. Place a heaped tablespoon of stuffing on each serving plate, then top with meat and skin. Traditionally this dish is eaten with Jukut Nangka Mekuah and steamed rice.', 'Corroborated by verified depth bundle (s02-baliblog-guling).'),
    ('bacalhau-a-bras', '4d8c0183-f578-4709-a91d-c23877e0c1e5', '6e48fa42-7245-50c5-a416-147d3d449521', 'garnish', 'Black olives & chopped parsley', 'essential', NULL, 'likely', 'f7396fca-4ff0-5f75-8973-74aaa3714654', 'At the end, adjust the seasoning and sprinkle parsley and olives onto the finished plate.', 'Corroborated by verified depth bundle (s01-historia-bacalhau-bras).'),
    ('bandeja-paisa', '3204d31b-9ccf-4784-94b6-6c21ee3d6880', '150fa252-bb02-43d6-8c7d-ea70063c5d26', 'carrier', 'Corn arepa', 'essential', 'Antioquia', 'likely', '67067135-7713-5c20-a6f4-cacf17ad97a2', 'you’re likely to encounter the following on your plate: minced meat, chorizo, fried pork, fried egg, black pudding, red kidney beans cooked with pork, a corn arepa, plantain, rice, hogao sauce and a slice of avocado.', 'Corroborated by verified depth bundle (s06-colombia-travel-five-foods).'),
    ('bibimbap', '03a8712c-cf59-4762-84ea-271e0a0afc40', '5aad5862-56e9-43e4-998d-e6ebc7e86fbb', 'condiment', 'Gochujang (fermented chili paste)', 'essential', NULL, 'likely', '043625ac-95e7-5b13-abd0-bc3b42357c04', 'Add a dollop of that staple of Korean cuisine, red pepper paste, or gochujang (고추장), for the final kick. Mix it all together with the standard long-handled Korean spoon.', 'Corroborated by verified depth bundle (korea-net-dolsot-bibimbap).'),
    ('biryani-hyderabadi', 'a486d9f3-7031-4ddf-a11d-648ba1e17ac7', 'e3187604-124a-4fac-824f-87ed42f3bed9', 'condiment', 'Mirchi ka salan', 'essential', 'Hyderabad', 'likely', 'c7bc511c-198d-5751-85c1-5ae7ed50a343', 'There are choices in meat cuts, like nalli (marrow bone) or raan (thigh), and an assortment of toppings of chilli chicken and boiled egg.', 'Corroborated by verified depth bundle (thehindu-hyderabadi-biryani-secret).'),
    ('bouillabaisse', '1d28504c-23b5-49e8-a0ef-6b09c46d3ac3', 'f828cca2-32e7-4165-b946-cf208d470b76', 'condiment', 'Rouille', 'essential', 'Marseille', 'documented', '78086b4b-8029-5146-bcf4-444cf46ff0ff', 'De façon générale cette préparation est servie dans 2 plats différents : le poisson d’un côté, le bouillon sur le réchaud. Selon le goût du convive, les deux peuvent être mélangés dans une assiette creuse ou bien servis à part. Mais une règle demeure fondamentale, c’est le découpage du poisson devant les convives.', 'Corroborated by verified depth bundle (s05-marseille-tourisme-office-bouillabaisse).'),
    ('ceviche-peruvian', '611fab1f-5785-46c7-9151-2bb201fc3f8e', '7cd32cc0-b366-414e-ab2c-a766320c2d6f', 'side', 'Boiled sweet potato', 'essential', 'Peru', 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8', 'His favourite is a northern version made with skin-on, bone-in mackerel, quite unlike the white-fish ceviches we’re most familiar with. “You suck the fish from the bones, and it eat very slowly.”', 'Corroborated by verified depth bundle (s08-national-geographic-ceviche).'),
    ('chicken-tikka-masala', 'fa0cc9c7-b9df-482d-b2e7-b93b4259823b', 'e6b44561-1a88-460f-98dc-020ad7613143', 'carrier', 'Pilau or basmati rice', 'essential', NULL, 'likely', '63f3698f-9c78-55bc-a43b-5067d674dbed', 'It didn’t seem quite right to be able to order a curry dish at the neighborhood pub and wash down desi flavors with a pint.', 'Corroborated by verified depth bundle (s06-smithsonian-pickles-and-tea).'),
    ('chole-bhature', '681995f5-e4c6-4e52-b75a-d1faa99aa3f6', 'dac9b58e-7190-47bb-983b-ebb4a246819b', 'garnish', 'Sliced red onion & green chili', 'essential', NULL, 'likely', '25f3653d-394b-59b6-94ea-a780ca0cf675', 'The bowale kulchas are dropped into a large pot of chana for a few minutes and then served doused with the chana. … Surinder Sharma, who runs the dhaba, identifies a few: black pepper, rose petals, nutmeg, coriander powder, bay leaf, dried fenugreek leaves and red chilli powder.', 'Corroborated by verified depth bundle (s01-livemint-amritsar-bean).'),
    ('chongqing-hot-pot', 'edec00b1-6adc-4cb3-9537-647cf67baf7d', 'a0967733-3c52-42c4-ad3f-dc1d06b5958e', 'condiment', 'Sesame oil & minced garlic dipping bowl', 'essential', 'Chongqing', 'likely', '3540a885-9ec0-52ff-9f86-20310a5fb002', '他们用牛油、辣椒、花椒等佐料熬成一锅汤，将毛肚漂白洗净，去梗，作为主要菜品，顾客来了，点一份毛肚，给一碟芝麻酱和蒜泥的调和，且烫且吃。据说，这就是重庆毛肚火锅的起源和得名。抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以求干净而适合重庆人的口味，菜品也由单一的牛杂，转为增加了生鱼片、活鲫鱼、鸭杂、鳝鱼、血旺等，素菜也更丰富。“云龙火锅”、“一四一”、“夜光杯”等老字号十分著名，一些外来的达官贵人、名人雅士一到重庆都要到这些火锅店中品尝。“日暮长街吃火锅，家家扶得醉人归”便是对当时人们吃火锅的盛况的真实写照。', 'Corroborated by verified depth bundle (s07-3gmuseum-huoguo).'),
    ('doner-kebab', 'cd33af19-c3ff-4b37-9a47-aeda23eb6cb9', 'f5fecc6f-cf42-41c2-a5e2-170f09c0ede5', 'carrier', 'Flatbread (pide or lavaş)', 'essential', NULL, 'likely', '6b82b60a-cf9f-5180-a1fa-30f9bbdf6946', '~185 g uncooked', 'Corroborated by verified depth bundle (iskender-bursa-heritage).'),
    ('doro-wat', '3b88d5da-b021-4e3a-bc2f-b3210ca8d0ce', '52e7f84f-6aa0-4b53-95dd-274707436c81', 'carrier', 'Injera', 'essential', 'Ethiopia & Eritrea', 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa', 'In Ethiopia, meals are often communal experiences, with friends and family gathering around a shared platter, using injera to scoop up mouthfuls of flavorful wat (stew).', 'Corroborated by verified depth bundle (eatshistory-doro-wat-injera).'),
    ('falafel', '2000baff-2298-4d8a-9058-ac134eae6cce', '1917ea50-e801-4003-8188-66c5448ce46e', 'condiment', 'Tahini sauce', 'essential', NULL, 'likely', '7c96882c-794c-55a9-b09c-376f8b54d1e2', 'Taameya is usually eaten for breakfast, though true disciples will eat it in the evening too.', 'Corroborated by verified depth bundle (mee-egypt-taameya).'),
    ('goulash-hungarian', '827b9984-3b83-430d-addc-f76de3c87e56', '3ec1ea8c-a3e3-4b85-93dc-d36d2111980f', 'carrier', 'Rustic white bread', 'essential', NULL, 'likely', '70d0be38-e355-54d7-9d9d-0c5aab44d68f', 'Sour cream or flour are never added. Neither is hot paprika (although it is served at the table).', 'Corroborated by verified depth bundle (tastehungary-gulyas-guide).'),
    ('jollof-rice', '5ae14fdd-409c-42e7-adec-c94902e4e7af', '497ee0ef-465d-42c7-9bf8-3296ce0a380b', 'side', 'Fried sweet plantains', 'essential', NULL, 'documented', '07ff0a88-c04e-5c30-ae46-f2c43b54c5e4', 'Common Accompaniments Fried plantain, moi moi, coleslaw Shito, kelewele, fried fish Braised vegetables including cassava, cabbage, and carrot', 'Corroborated by verified depth bundle (mdpi-west-african-culinary-globalization).'),
    ('kimchi-jjigae', 'a2d15244-0b95-4561-a456-b30c80d0fbe1', '985a120f-7e09-45e9-be22-81828956472a', 'carrier', 'Steamed short-grain rice', 'essential', NULL, 'documented', '82cbd0d6-73ef-55e4-9b36-af24b01b4d3a', 'It became common practice to enjoy boiled pork with freshly made kimchi that same day with those who came to offer assistance.', 'Corroborated by verified depth bundle (s02-nfm-kimjang).'),
    ('laksa', 'e2a82dd0-b190-4019-9b72-444ac15134e3', '11c79d7b-4bfc-5791-8fd6-091802fa45ba', 'condiment', 'Sambal belacan', 'essential', NULL, 'documented', '200b1e4c-5a69-5bf4-84a8-2ce656fe4a78', 'The famous Penang Laksa, known for its diverse flavors in the broth, is served with slices of cucumber, salad leaves, eggs, lime, shrimp paste (petis), and bird''s eye chili.', 'Corroborated by verified depth bundle (s01-jkkn-laksa-penang).'),
    ('nasi-goreng', '3dae8e2e-b52d-4530-aaf7-96367cb29fde', '9f592080-5ac2-4faf-9f92-449371d436c2', 'side', 'Krupuk (crackers)', 'essential', 'Indonesia', 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c', 'Gardjito et al. (5) highlighted that the uniqueness of Indonesian nasi goreng lies in its customary garnish of crackers and pickles, which are noted for their ability to stimulate appetite.', 'Corroborated by verified depth bundle (s06-canrea2024).'),
    ('pad-thai', 'db619f50-75a1-46b4-9344-6fbb4e72b31b', 'eddd86af-b937-42dc-8906-faaec1681496', 'garnish', 'Fresh bean sprouts & garlic chives', 'essential', NULL, 'likely', 'f4f096ff-0583-5199-b39f-cb3fb94a2f50', 'Mix well, spoon portions onto two individual serving dishes, garnish with the remaining bean sprouts and lime quarters, and serve.', 'Corroborated by verified depth bundle (s01-gastronomica-finding-pad-thai).'),
    ('peking-duck', '7503d7a5-3969-4c1d-8af7-fbf09f70cbf5', '1d2b36f4-0e39-4e93-920e-c0a5da7002f2', 'carrier', 'Thin steamed pancakes', 'essential', 'Beijing', 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06', 'With a long knife, the chef shears off slices of lacquered skin and then succulent meat, laying them neatly on a serving platter.', 'Corroborated by verified depth bundle (s03-national-geographic-peking-duck).'),
    ('pho-vietnamese', 'a2ad32ba-f873-4736-b020-77892652f00c', 'ed87c09c-fb03-4c2c-af75-0f3835321923', 'side', 'Quẩy (fried dough sticks)', 'regional', 'Hanoi', 'documented', '177e2797-b53b-5644-8eee-2513692b86c3', 'Một bát phở truyền thống Hà Nội hội tụ đầy đủ sự tinh tế: sợi bánh phở làm từ gạo tẻ, thịt (thịt bò đối với phở bò và thịt gà đối với phở gà) chan nước dùng thơm ngọt ninh từ xương (xương bò ninh nước dùng cho phở bò; xương gà, lợn với phở gà) kết hợp các gia vị đặc trưng, thêm hành, rau mùi (có cửa hàng thêm rau húng) và ăn kèm với quẩy, nêm nếm dấm tỏi, tương ớt, chanh, hạt tiêu…tuỳ theo sở thích.', 'Corroborated by verified depth bundle (s15-vta-bao-ton-va-phat-trien-di-san-pho-ha-noi).'),
    ('pierogi', 'ebc557c4-de7a-4b06-bbe1-36ee898af86e', 'b2ada13a-ad8c-42b6-8a31-876078a106f5', 'garnish', 'Caramelized onions in butter', 'essential', 'Poland', 'likely', 'd81bfd5f-ec9e-5dcb-91ea-5cc59e7c7c7a', 'You want to try some good Polish vodka, Polish kiełbasa, and Polish pierogi (‘pierogi’ is plural, so we don’t say ‘pierogis’).', 'Corroborated by verified depth bundle (eatpolska-pierogi-fillings).'),
    ('ramen', '6047f1a9-3060-4a54-ac91-d88b400ca6c5', '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44', 'side', 'Gyoza (pan-fried dumplings)', 'typical', 'Japan', 'likely', '1124bb46-c369-501b-8d09-278144d88ae9', 'Slurping is not impolite and is, in fact, the standard way to eat ramen.', 'Corroborated by verified depth bundle (jnto-ramen-guide).'),
    ('risotto-alla-milanese', 'b6ea5d67-4608-4e59-aaa3-d9454781e1e2', '49291b0c-b8f8-54c0-bcae-7142704715a5', 'side', 'Ossobuco alla milanese', 'typical', 'Milan', 'likely', '8ee6e1a9-25ea-5179-bbcb-b6fafc7e5377', 'It is served immediately and eaten warm, which is why it is mainly a winter dish.', 'Corroborated by verified depth bundle (s02-ricetoday-irri).'),
    ('shakshuka', 'a448e136-06bf-485c-965f-4f5da9596ba0', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'carrier', 'Crusty bread or challah / pita', 'essential', NULL, 'documented', 'f8897d29-55a3-581b-880d-5a193fb8a194', 'the eating section', 'Corroborated by verified depth bundle (s01-shakshuka-field-guide).'),
    ('tacos-al-pastor', '6162cb97-02b8-48dc-9ed9-c3d242d5c98e', '10779b56-148d-4c5c-9c54-b90c113c4608', 'garnish', 'Chopped white onion, cilantro & pineapple', 'essential', 'Central Mexico', 'likely', 'd81ac4cf-bcc7-5425-87f5-e11855e14b83', 'The interview concludes when someone orders 5 tacos al pastor and Mr. Altamirano allows me to take pictures and observe him making the tacos.', 'Corroborated by verified depth bundle (historicalmx-tacos-al-pastor).'),
    ('tagine-moroccan', '4fa98ea0-5d40-4b24-b896-290b29dd01ea', '3b521d38-14e7-41e4-8a67-269941745dd5', 'carrier', 'Warm Moroccan round bread (khobz)', 'essential', 'Morocco', 'likely', 'ee8ed6de-4b38-5555-a4e0-4a9760fa76ee', 'Before starting the meal, the guests wash their hands in a copper or silver tass that is presented to each guest in turn at the dinner table before the meal is served.', 'Corroborated by verified depth bundle (wipo-ompic-gastronomic-tourism).'),
    ('tom-yum', 'fb9592f6-da79-4c2d-9e2e-806ee5e17dd3', '38faac1f-67f5-43c1-a2cb-77d702cb8068', 'carrier', 'Steamed jasmine rice', 'essential', NULL, 'likely', '83c75954-acd1-5213-a5e6-685f2da4cdc4', 'วิธีทําต้มยํา:** 1. นําน้ําเชื้อใส่หม้อ ปรุงรสด้วยน้ําปลา เกลือ 2. ใส่ใบมะกรูด 3. ใส่กุ้งลงไปต้มให้สุก 4. ใส่พริกขี้หนูสวน และเห็ดฟาง 5. บีบมะนาวลงไปในชามที่จะเสิร์ฟ 6. เทน้ําต้มยําจากหม้อลงไปในชาม 7. ชิมให้มีรสเปรี้ยวนํา 8. จากนั้นค่อยตักกุ้งและเห็ดลงชาม 9.', 'Corroborated by verified depth bundle (v10-michelin-akkee-tomyum).');
  CREATE TEMP TABLE gus272_taste_o (slug text PRIMARY KEY, dish_id uuid, flavor_tags text[], texture_tags text[], heat_level text, evidence_status text, source_id uuid, locator text, scope_note text) ON COMMIT DROP;
  INSERT INTO gus272_taste_o VALUES
    ('adobo-filipino', 'e188d7e0-ead3-421b-9ac3-b9086e028042', ARRAY['savory', 'tangy', 'garlicky', 'salty', 'umami']::text[], ARRAY['tender', 'juicy']::text[], 'mild', 'likely', '76047f8f-b70e-5a4b-bf36-9a2501e68271', 'Common ingredients include vinegar, soy sauce, garlic, bay leaves, and black pepper. The local flavors make Filipino adobo much sweeter, sourer, and saltier in taste compared to other versions.', 'Derived from verified depth bundle (philstar-adobo-google-doodle).'),
    ('aloo-gobi', '6d15c70e-e2be-453d-9ebf-1eb49e86cc53', ARRAY['savory', 'earthy', 'aromatic', 'spicy']::text[], ARRAY['tender', 'soft']::text[], 'medium', 'likely', 'c5bef968-ce30-5068-ae25-ebf39e8862e1', 'A little liquid is added to the dish, leaving it fairly dry with bold, intense flavors and textures.', 'Derived from verified depth bundle (s04-explorepartsunknown-aloo-gobi).'),
    ('american-fried-rice', 'df1bb0c6-0742-41de-96c1-2003a371a99b', ARRAY['savory', 'sweet', 'tangy']::text[], ARRAY['soft', 'crispy']::text[], 'none', 'likely', '5f6dc510-774b-53c1-8f81-ec2d2ffe021d', 'แต่ที่เป็นซิกเนเจอร์ของ **ข้าวผัดอเมริกัน** ที่ไม่ว่าจะผ่านไปกี่สิบปี ก็ยังคงเป็นข้าวผัดสีแดงที่มาจากซอสมะเขือเทศ และมีรสชาติเปรี้ยวหวานที่เป็นเอกลักษณ์ของ **ข้าวผัดอเมริกัน**', 'Derived from verified depth bundle (s05-cookingin-th-american-fried-rice).'),
    ('arroz-con-pollo', '38287f48-3619-4e1b-84ed-77ccdd2a64dd', ARRAY['savory', 'herbaceous', 'aromatic', 'garlicky']::text[], ARRAY['tender', 'juicy']::text[], 'mild', 'likely', '74e1d067-4e35-5609-84f7-bdec9b122597', 'What makes the Peruvian version distinct? … “Other countries, they do red, they do yellow. In Peru, arroz con pollo is always green.” … Exemplary rice, Berroa said, warrants its own adjective: “graneado.” The term translates as “loose” and describes moist, fluffy grains that don’t stick together.', 'Derived from verified depth bundle (s02-americastestkitchen-arroz).'),
    ('ayam-pansuh', '22af9e21-2502-453f-b4b5-51c3a63d451b', ARRAY['savory', 'aromatic', 'herbaceous', 'earthy']::text[], ARRAY['tender', 'brothy', 'juicy']::text[], 'mild', 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19', 'He said the resulting steam from the chicken cooked in the bamboo would be its gravy. … He said this natural cooking method would seal in the flavours and produce astonishingly tender and juicy chicken with aromatic gravy.', 'Derived from verified depth bundle (s01-malaymail-ayam-pansuh).'),
    ('baba-ganoush', 'f44a3802-641f-456c-a367-ba3aa7a2556e', ARRAY['smoky', 'nutty', 'tangy', 'garlicky', 'savory']::text[], ARRAY['creamy', 'silky']::text[], 'none', 'likely', '116b6432-99d8-516c-9c08-cac7690452a5', 'I knew that the babas that turned my head over a lifetime of eating in Lebanese restaurants were the unabashedly smoky ones. … Once roasted, the flesh inside is meltingly tender.', 'Derived from verified depth bundle (s02-cookswithoutborders).'),
    ('babi-guling', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', ARRAY['savory', 'aromatic', 'spicy', 'rich', 'garlicky']::text[], ARRAY['crispy', 'juicy', 'tender']::text[], 'medium', 'likely', '79eeebfa-5efc-56f4-a2b8-0b332023c4d0', 'Crisp skin and spice-infused meat are the heart of the dish.', 'Derived from verified depth bundle (s03-santai-babi-guling-lawar).'),
    ('bacalhau-a-bras', '6e48fa42-7245-50c5-a416-147d3d449521', ARRAY['savory', 'salty', 'rich', 'briny']::text[], ARRAY['creamy', 'crispy', 'soft']::text[], 'none', 'likely', '0015e877-ab4a-5bf3-a2c8-d25b2654ee1d', 'The salt cod is rehydrated until it is rendered juicy again, and the flakes of fish are separated and mixed together with crispy shoestring fries and lightly scrambled eggs.', 'Derived from verified depth bundle (s03-roads-and-kingdoms-bacalhau-a-bras).'),
    ('bandeja-paisa', '150fa252-bb02-43d6-8c7d-ea70063c5d26', ARRAY['savory', 'rich', 'salty', 'earthy']::text[], ARRAY['hearty', 'crispy', 'tender']::text[], 'none', 'likely', '121f9004-da31-5bf8-9e9f-ded0f5275d7c', 'Para la familia de Olga, la sazón que ella tiene es la mejor, cuando ven que monta al fogón varias ollas ya saben que se viene una buena ‘comelona’, pero lo que más le gusta a don Eugenio son los ‘frisoles’, como él dice; “a mí, como buen antioqueño me levantaron comiendo frisoles, pero los que prepara mi esposa son los mejores con su pesuña, buen guiso y bien espesos”.', 'Derived from verified depth bundle (s03-radionacional-historia).'),
    ('bibimbap', '5aad5862-56e9-43e4-998d-e6ebc7e86fbb', ARRAY['savory', 'umami', 'spicy', 'nutty', 'fermented']::text[], ARRAY['tender', 'crunchy', 'crispy']::text[], 'medium', 'likely', '043625ac-95e7-5b13-abd0-bc3b42357c04', 'The colors green, red, yellow, white and black are represented by lettuce and spinach, red pepper paste and carrots, Asian radish and egg yolk strips, rice and egg white strips, and laver seaweed and fernbrake.', 'Derived from verified depth bundle (korea-net-dolsot-bibimbap).'),
    ('biryani-hyderabadi', 'e3187604-124a-4fac-824f-87ed42f3bed9', ARRAY['aromatic', 'savory', 'spicy', 'rich', 'floral']::text[], ARRAY['tender', 'flaky', 'juicy']::text[], 'medium', 'likely', '66d80bc8-ed45-529c-a7d9-c688babfe32f', 'Unlike other variants of biryani, where the taste of the flavoured meat dominates, the famed Hyderabadi biryani allows the saffron-infused rice to preside over other ingredients.', 'Derived from verified depth bundle (indianexpress-paradise-biryani).'),
    ('bouillabaisse', 'f828cca2-32e7-4165-b946-cf208d470b76', ARRAY['savory', 'briny', 'aromatic', 'garlicky', 'herbaceous']::text[], ARRAY['brothy', 'silky', 'tender']::text[], 'mild', 'documented', 'f3bda805-89a7-5a55-922c-6d0145dfeb91', 'Bouillabaisse, this golden soup, this incomparable golden soup which embodies and concentrates all the aromas of our shores', 'Derived from verified depth bundle (s23-tudublin-belledent-bouillabaisse-dish-in-motion).'),
    ('ceviche-peruvian', '7cd32cc0-b366-414e-ab2c-a766320c2d6f', ARRAY['tangy', 'citrusy', 'briny', 'spicy', 'herbaceous']::text[], ARRAY['tender', 'juicy', 'crunchy']::text[], 'medium', 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8', 'As the proteins coagulate, the fish appears to cook, becoming firmer and opaque as the lime mingles with the other ingredients to create a fiery liquor known as leche de tigre (‘tiger’s milk’).', 'Derived from verified depth bundle (s08-national-geographic-ceviche).'),
    ('chicken-tikka-masala', 'e6b44561-1a88-460f-98dc-020ad7613143', ARRAY['rich', 'savory', 'aromatic', 'tangy', 'smoky']::text[], ARRAY['creamy', 'tender']::text[], 'mild', 'likely', 'c4dc3478-a56c-503b-b55f-f6e93120591b', 'mild curry dish of chicken in a tomato-based sauce, cooked tandoori style (in a charcoal-fired oven). Optional hefty dose of tartrazine lends luminescent orange glow.', 'Derived from verified depth bundle (s08-bbc-2001-ecyclopedia-chicken-tikka-masala).'),
    ('chole-bhature', 'dac9b58e-7190-47bb-983b-ebb4a246819b', ARRAY['savory', 'spicy', 'tangy', 'aromatic', 'earthy']::text[], ARRAY['hearty', 'crispy', 'airy']::text[], 'medium', 'likely', '25f3653d-394b-59b6-94ea-a780ca0cf675', 'Simmered slowly and gently, the chickpeas take on a velvety, creamy consistency.', 'Derived from verified depth bundle (s01-livemint-amritsar-bean).'),
    ('doner-kebab', 'f5fecc6f-cf42-41c2-a5e2-170f09c0ede5', ARRAY['savory', 'smoky', 'rich', 'aromatic']::text[], ARRAY['juicy', 'tender', 'charred']::text[], 'mild', 'likely', '960c2c41-539b-5bad-b9fa-25ae45dbddc2', 'German media highlighted that, if Türkiye’s application had been approved, the standard German-style döner — often served with yogurt-based sauces, fresh vegetables, or wrapped in flatbread — would have been restricted or banned, creating significant challenges for vendors and potentially affecting up to 60,000 jobs.', 'Derived from verified depth bundle (hurriyet-eu-tsg-withdrawal).'),
    ('doro-wat', '52e7f84f-6aa0-4b53-95dd-274707436c81', ARRAY['spicy', 'rich', 'aromatic', 'savory', 'earthy']::text[], ARRAY['tender', 'velvety', 'hearty']::text[], 'hot', 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa', 'Cook until the chicken is tender and the sauce is thick and deeply red—about 45 minutes to an hour. Add boiled eggs during the last 10 minutes, allowing them to soak up the spicy sauce.', 'Derived from verified depth bundle (eatshistory-doro-wat-injera).'),
    ('falafel', '1917ea50-e801-4003-8188-66c5448ce46e', ARRAY['savory', 'herbaceous', 'earthy', 'garlicky', 'aromatic']::text[], ARRAY['crispy', 'crunchy', 'airy']::text[], 'mild', 'likely', '7c96882c-794c-55a9-b09c-376f8b54d1e2', '"The Syrian falafel is quite dry and dense, versus the Egyptian one that is fluffier… Maybe because I’m Egyptian, I would say ours has more flavour."', 'Derived from verified depth bundle (mee-egypt-taameya).'),
    ('goulash-hungarian', '3ec1ea8c-a3e3-4b85-93dc-d36d2111980f', ARRAY['savory', 'rich', 'smoky', 'aromatic', 'earthy']::text[], ARRAY['brothy', 'tender', 'hearty']::text[], 'mild', 'likely', 'd23c4485-ade3-57e6-baa9-d2d9ab4224ef', 'Shin is ideal because it becomes gelatinous when tender. Ox heart and ox cheek both work too.', 'Derived from verified depth bundle (natgeo-deconstructing-goulash).'),
    ('jollof-rice', '497ee0ef-465d-42c7-9bf8-3296ce0a380b', ARRAY['savory', 'smoky', 'spicy', 'tangy', 'aromatic']::text[], ARRAY['tender', 'grainy']::text[], 'medium', 'documented', '07ff0a88-c04e-5c30-ae46-f2c43b54c5e4', 'Signature Flavor Profile Smoky “party jollof” flavor associated with firewood cooking Aromatic and slightly sweeter flavor balance Seafood flavor profile', 'Derived from verified depth bundle (mdpi-west-african-culinary-globalization).'),
    ('kimchi-jjigae', '985a120f-7e09-45e9-be22-81828956472a', ARRAY['fermented', 'spicy', 'tangy', 'umami', 'savory']::text[], ARRAY['brothy', 'tender', 'hearty']::text[], 'hot', 'likely', '5a393493-4e46-5c5d-820f-4026c4f6ed8d', 'These findings show the crucial role played by temperature in controlling the fermentation process, thereby influencing the bacterial succession and the resulting flavor and taste of the product.', 'Derived from verified depth bundle (s03-heliyon-temperature-kimchi).'),
    ('moussaka-greek', '00000000-0000-0000-0000-000000000020', ARRAY['savory', 'rich', 'aromatic', 'earthy']::text[], ARRAY['creamy', 'tender', 'hearty']::text[], 'none', 'likely', 'c50047e2-f013-5855-8095-544f358592ed', '1 kg ground beef ½ cup olive oil 2 onions, finely chopped 1 glass white wine 1 tbsp tomato paste A pinch of cinnamon Salt and pepper to taste For the white sauce (Bechamel): 6 tbsp butter 8 tbsp flour 1 liter milk 1 egg grated nutmeg', 'Derived from verified depth bundle (s06-gnto-mousaka).'),
    ('nasi-goreng', '9f592080-5ac2-4faf-9f92-449371d436c2', ARRAY['savory', 'umami', 'smoky', 'sweet', 'garlicky']::text[], ARRAY['tender', 'grainy', 'crispy']::text[], 'regional_spectrum', 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c', 'Singkawang fried rice (Fig. 5b) is an iconic dish in the region, that is famous for its thick soy sauce seasoning, and the rice is dry with a characteristic garlic fragrance.', 'Derived from verified depth bundle (s06-canrea2024).'),
    ('pad-thai', 'eddd86af-b937-42dc-8906-faaec1681496', ARRAY['tangy', 'sweet', 'salty', 'umami', 'nutty']::text[], ARRAY['chewy', 'crunchy', 'tender']::text[], 'mild', 'likely', 'cf5eec00-c01f-5105-b310-8e785643844a', 'The sour taste comes from the paste made from the fruit of the tamarind tree that grows everywhere in Thailand, while the saltiness is produced by the country’s signature fermented fish sauce. As for the sweet flavor, it comes from the sugar of the coconut or palmyra tree.', 'Derived from verified depth bundle (s02-smithsonian-surprising-history-pad-thai).'),
    ('paella-valenciana', '8c143316-666b-4c9a-99ee-3cc9864a80d3', ARRAY['savory', 'aromatic', 'smoky', 'earthy']::text[], ARRAY['tender', 'crispy', 'grainy']::text[], 'none', 'likely', '81bbc02c-3db7-5c96-b9c9-6594feb24a94', 'En el siglo XVIII, aparece en un manuscrito de recetas la primera cita referente a la paella o «arroz a la valenciana», explicando las técnicas para su elaboración y remarcando que el arroz debe quedar seco.', 'Derived from verified depth bundle (cultura-gob-paella).'),
    ('peking-duck', '1d2b36f4-0e39-4e93-920e-c0a5da7002f2', ARRAY['savory', 'rich', 'sweet', 'aromatic']::text[], ARRAY['crispy', 'juicy', 'tender']::text[], 'none', 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06', 'The crisp skin, dipped in white sugar, melts instantly in the mouth. The combination is irresistible: the fragrance of the meat and skin, the savoury hit of the sauce, the refreshing contrast of the vegetables.', 'Derived from verified depth bundle (s03-national-geographic-peking-duck).'),
    ('pho-vietnamese', 'ed87c09c-fb03-4c2c-af75-0f3835321923', ARRAY['savory', 'umami', 'aromatic', 'herbaceous']::text[], ARRAY['brothy', 'silky', 'tender']::text[], 'mild', 'likely', '844f26c2-a425-53c1-a1f0-9af7b0f46754', 'trong và cò màu vàng nhẹ như hổ phách', 'Derived from verified depth bundle (s19-24h-nhung-quan-pho-dam-chat-bac-sai-gon).'),
    ('pierogi', 'b2ada13a-ad8c-42b6-8a31-876078a106f5', ARRAY['savory', 'rich', 'earthy']::text[], ARRAY['soft', 'tender', 'chewy']::text[], 'none', 'documented', 'dae1aae7-be16-5839-b51c-64bdcccb7779', 'Pieróg o kształcie półkolistym z charakterystyczną falbanką w miejscu zlepienia. Na przekroju widoczne nadzienie otoczone warstwą ciasta.', 'Derived from verified depth bundle (gov-pl-pierogi-ruskie).'),
    ('poutine', '32fcfbcd-4292-42da-bb93-96197e733017', ARRAY['savory', 'rich', 'umami', 'salty']::text[], ARRAY['crispy', 'chewy', 'creamy']::text[], 'none', 'likely', 'f3322bae-b5fc-5bc2-8c3b-3e4b3cbf9c3d', 'du fromage "en crotte", sorte de fromage cheddar frais caractérisé par sa texture caoutchouteuse', 'Derived from verified depth bundle (s03-irepi-laval-la-poutine).'),
    ('ramen', '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44', ARRAY['umami', 'savory', 'rich', 'aromatic', 'salty']::text[], ARRAY['brothy', 'chewy', 'silky']::text[], 'regional_spectrum', 'likely', 'd2f40f7d-6f41-5fd4-ba4b-e142039a5a4b', 'What makes the long wait all worth it is the rich soup, made by slowly cooking pork bones over a long period and extracting maximum umami from the bone marrow. Another feature is the fine foamed layer of fat which covers the top of the bowl. The way it looks has given rise to a term unique to Hakata Isso - "tonkotsu cappuccino." The thin, flat noodles, of which 80% of customers order second servings, boast a smooth and supple texture.', 'Derived from verified depth bundle (raumen-museum).'),
    ('rendang', 'cb8e6e4b-e4d7-55b8-930a-7ae8f3ae75f7', ARRAY['rich', 'aromatic', 'spicy', 'savory', 'earthy']::text[], ARRAY['tender', 'hearty']::text[], 'hot', 'likely', '0a573596-dbff-5945-9e68-6b389638919b', 'The result is incredibly tender meat and intense spices that penetrate down to the fibers.', 'Derived from verified depth bundle (s03-indonesia-travel-rendang-padang).'),
    ('risotto-alla-milanese', '49291b0c-b8f8-54c0-bcae-7142704715a5', ARRAY['rich', 'savory', 'aromatic', 'floral', 'umami']::text[], ARRAY['creamy', 'velvety', 'tender']::text[], 'none', 'likely', '7d09b7b3-e421-55fb-b9c0-3fb5dc75ee44', 'Leggenda narra che il risotto giallo sia nato nella seconda metà del Cinquecento proprio nei cantieri del duomo, durante i lunghissimi lavori per la sua costruzione. … Un giorno, in occasione del matrimonio della figlia, un aiutante decise davvero di aggiungere lo zafferano al riso da offrire agli ospiti: il risultato fu un successo e colpì tutti per l’aroma e la tonalità brillante.', 'Derived from verified depth bundle (s01-lacucinaitaliana-santambrogio).'),
    ('shakshuka', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', ARRAY['tangy', 'savory', 'smoky', 'spicy', 'garlicky']::text[], ARRAY['soft', 'creamy', 'juicy']::text[], 'medium', 'documented', 'f8897d29-55a3-581b-880d-5a193fb8a194', 'the sensory section', 'Derived from verified depth bundle (s01-shakshuka-field-guide).'),
    ('tacos-al-pastor', '10779b56-148d-4c5c-9c54-b90c113c4608', ARRAY['savory', 'smoky', 'tangy', 'sweet', 'spicy', 'aromatic']::text[], ARRAY['juicy', 'charred', 'tender']::text[], 'medium', 'likely', '9b5313ae-a853-5ae5-afd4-b99bccb462fa', 'The borough’s nightlife smells of cilantro, onion, and roasted pineapple.', 'Derived from verified depth bundle (cdmx-benito-juarez-pastor).'),
    ('tagine-moroccan', '3b521d38-14e7-41e4-8a67-269941745dd5', ARRAY['aromatic', 'savory', 'rich', 'sweet', 'earthy']::text[], ARRAY['tender', 'velvety', 'juicy']::text[], 'mild', 'likely', '6d6c3e8f-4a2f-5503-9fa3-9b15cde1a7ff', 'Yet as succulent as that lamb or beef or chicken might be, it sometimes seems that the sole purpose of a tagine is the final sauce, the rich melody of concentrated flavors mopped up with hunks of bread.', 'Derived from verified depth bundle (koehler-morocco-culinary-journey).'),
    ('tom-yum', '38faac1f-67f5-43c1-a2cb-77d702cb8068', ARRAY['sour', 'aromatic', 'herbaceous', 'spicy', 'citrusy', 'umami']::text[], ARRAY['brothy', 'tender']::text[], 'medium', 'documented', '03474d90-38ed-5492-9fe6-a5f26b7dd1e4', 'ปัจจุบันต้มยํากุ้งเป็นอาหารประเภทแกงประจําชาติไทย ที่ชาวต่างชาตินิยมมากที่สุด เพราะมีคุณค่าทางอาหารสูง มีรสเผ็ดไม่มาก แต่มีกลิ่นหอมจากพืชผักสมุนไพร ที่ช่วยขับเลือดลมให้เดินสะดวก ทําให้มีสุขภาพแข็ง', 'Derived from verified depth bundle (s01-ich-thailand-tomyum-kung).');
  CREATE TEMP TABLE gus272_acc_n (slug text PRIMARY KEY, id uuid, dish_id uuid, role text, label text, frequency text, region_note text, evidence_status text, source_id uuid, locator text, scope_note text) ON COMMIT DROP;
  INSERT INTO gus272_acc_n VALUES
    ('adobo-filipino', 'adaa8420-10e3-46ef-93af-90e80aa415ca', 'e188d7e0-ead3-421b-9ac3-b9086e028042', 'carrier', 'Rice', 'typical', NULL, 'likely', '76047f8f-b70e-5a4b-bf36-9a2501e68271', 'Whether it''s eaten with rice, pandesal or just on its own', NULL),
    ('aloo-gobi', '2e6ff6d1-b0cd-4657-9fc3-3cd5acb27663', '6d15c70e-e2be-453d-9ebf-1eb49e86cc53', 'carrier', 'Roti', 'typical', NULL, 'likely', '0b50da33-05a0-5125-85ed-3e7dc9702ff7', 'best savoured rolled up in soft rotis slathered with homemade ghee', NULL),
    ('american-fried-rice', 'd718bd76-8016-4389-a3f7-0a246717448d', 'df1bb0c6-0742-41de-96c1-2003a371a99b', 'side', 'Fried egg', 'essential', NULL, 'likely', 'fc0f59c0-06fb-5e31-b6ad-c589da9d8696', 'place the fried egg on top of the rice', NULL),
    ('arroz-con-pollo', '5d05b987-e1cc-4402-91d8-712ad5ab95d1', '38287f48-3619-4e1b-84ed-77ccdd2a64dd', 'condiment', 'Salsa criolla', 'typical', 'Peru', 'likely', '5f223046-735d-5658-bd85-fda46b877665', 'It’s usually served with an onion and lime relish called salsa criolla', NULL),
    ('ayam-pansuh', 'a832d7e4-59c0-4e0d-a668-b86965b3fb8e', '22af9e21-2502-453f-b4b5-51c3a63d451b', 'carrier', 'Steamed rice', 'typical', NULL, 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19', 'is best eaten with steaming hot plain rice', NULL),
    ('baba-ganoush', '0f1a401e-f81d-439c-b313-954651d4a5d0', 'f44a3802-641f-456c-a367-ba3aa7a2556e', 'carrier', 'Warm pita bread', 'typical', NULL, 'likely', '5f7d63f5-2aca-5aca-bc83-f472757297a4', 'Served as a dip accompanied by warm pita bread', NULL),
    ('babi-guling', 'fb7f4a4b-3b4c-4ebf-97e6-57355b306a70', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', 'side', 'Lawar', 'essential', 'Bali', 'likely', 'a5ec684d-bd0e-52bc-b879-a1fdfdd1e6c9', 'the classic babi guling includes the signature crispy pork skin, tender meat, and lawar', NULL),
    ('bacalhau-a-bras', '4d8c0183-f578-4709-a91d-c23877e0c1e5', '6e48fa42-7245-50c5-a416-147d3d449521', 'garnish', 'Black olives & chopped parsley', 'essential', NULL, 'documented', 'ef668c61-2602-5880-8b8e-527f8727e5c9', 'chopped parsley and decorated with black olives', NULL),
    ('bandeja-paisa', '3204d31b-9ccf-4784-94b6-6c21ee3d6880', '150fa252-bb02-43d6-8c7d-ea70063c5d26', 'carrier', 'Corn arepa', 'essential', 'Antioquia', 'likely', '67067135-7713-5c20-a6f4-cacf17ad97a2', 'red kidney beans cooked with pork, a corn arepa, plantain, rice, hogao sauce and a slice of avocado', NULL),
    ('bibimbap', '03a8712c-cf59-4762-84ea-271e0a0afc40', '5aad5862-56e9-43e4-998d-e6ebc7e86fbb', 'condiment', 'Gochujang (fermented chili paste)', 'typical', NULL, 'likely', '043625ac-95e7-5b13-abd0-bc3b42357c04', 'Add a dollop of that staple of Korean cuisine, red pepper paste, or gochujang', NULL),
    ('biryani-hyderabadi', 'a486d9f3-7031-4ddf-a11d-648ba1e17ac7', 'e3187604-124a-4fac-824f-87ed42f3bed9', 'condiment', 'Mirchi ka salan', 'typical', 'Hyderabad', 'unverified', NULL, NULL, 'No source found yet.'),
    ('bouillabaisse', '1d28504c-23b5-49e8-a0ef-6b09c46d3ac3', 'f828cca2-32e7-4165-b946-cf208d470b76', 'condiment', 'Rouille', 'typical', 'Marseille', 'documented', '78086b4b-8029-5146-bcf4-444cf46ff0ff', 'On servira également la ou les sauces (rouille ou aïoli)', NULL),
    ('ceviche-peruvian', '611fab1f-5785-46c7-9151-2bb201fc3f8e', '7cd32cc0-b366-414e-ab2c-a766320c2d6f', 'side', 'Boiled sweet potato', 'typical', 'Peru', 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8', 'In Peru, it’s served with everything from sweet potato to toasted corn', NULL),
    ('chicken-tikka-masala', 'fa0cc9c7-b9df-482d-b2e7-b93b4259823b', 'e6b44561-1a88-460f-98dc-020ad7613143', 'carrier', 'Pilau or basmati rice', 'typical', NULL, 'unverified', NULL, NULL, 'No source found yet.'),
    ('chole-bhature', '681995f5-e4c6-4e52-b75a-d1faa99aa3f6', 'dac9b58e-7190-47bb-983b-ebb4a246819b', 'garnish', 'Diced onion & green chili', 'typical', NULL, 'likely', '790bcc5b-6b52-59ab-8390-010918dd7ca1', 'topped with pickled carrots, green chillies, diced onions', NULL),
    ('chongqing-hot-pot', 'edec00b1-6adc-4cb3-9537-647cf67baf7d', 'a0967733-3c52-42c4-ad3f-dc1d06b5958e', 'condiment', 'Sesame oil & minced garlic dipping bowl', 'typical', 'Chongqing', 'likely', '574b19d7-c25f-5530-b2f1-806c2abd8fa5', '可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成', NULL),
    ('doner-kebab', 'cd33af19-c3ff-4b37-9a47-aeda23eb6cb9', 'f5fecc6f-cf42-41c2-a5e2-170f09c0ede5', 'carrier', 'Flatbread', 'typical', 'Germany', 'likely', '960c2c41-539b-5bad-b9fa-25ae45dbddc2', 'often served with yogurt-based sauces, fresh vegetables, or wrapped in flatbread', NULL),
    ('doro-wat', '3b88d5da-b021-4e3a-bc2f-b3210ca8d0ce', '52e7f84f-6aa0-4b53-95dd-274707436c81', 'carrier', 'Injera', 'essential', 'Ethiopia', 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa', 'using injera to scoop up mouthfuls of flavorful wat', NULL),
    ('falafel', '2000baff-2298-4d8a-9058-ac134eae6cce', '1917ea50-e801-4003-8188-66c5448ce46e', 'condiment', 'Tahini sauce', 'optional', NULL, 'likely', '231c662d-e774-51b2-8f75-b3ea9fa4d02b', 'Can also add diced tomatoes, diced cucumbers, pickles, and tahini sauce', NULL),
    ('goulash-hungarian', '827b9984-3b83-430d-addc-f76de3c87e56', '3ec1ea8c-a3e3-4b85-93dc-d36d2111980f', 'carrier', 'Rustic white bread', 'typical', NULL, 'likely', '70d0be38-e355-54d7-9d9d-0c5aab44d68f', 'eaten with plain, white, thick-crusted bread', NULL),
    ('jollof-rice', '5ae14fdd-409c-42e7-adec-c94902e4e7af', '497ee0ef-465d-42c7-9bf8-3296ce0a380b', 'side', 'Fried plantain', 'typical', NULL, 'documented', '07ff0a88-c04e-5c30-ae46-f2c43b54c5e4', 'Common Accompaniments Fried plantain, moi moi, coleslaw', NULL),
    ('kimchi-jjigae', 'a2d15244-0b95-4561-a456-b30c80d0fbe1', '985a120f-7e09-45e9-be22-81828956472a', 'carrier', 'Steamed short-grain rice', 'typical', NULL, 'unverified', NULL, NULL, 'No source found yet.'),
    ('laksa', 'e2a82dd0-b190-4019-9b72-444ac15134e3', '11c79d7b-4bfc-5791-8fd6-091802fa45ba', 'condiment', 'Sambal belacan', 'regional', 'Johor', 'documented', '507095f3-de64-524f-b074-be68d7808a2f', 'Hidangkan bersama sambal belacan di sebelah', NULL),
    ('nasi-goreng', '3dae8e2e-b52d-4530-aaf7-96367cb29fde', '9f592080-5ac2-4faf-9f92-449371d436c2', 'side', 'Krupuk (crackers)', 'typical', 'Indonesia', 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c', 'customary garnish of crackers and pickles', NULL),
    ('pad-thai', 'db619f50-75a1-46b4-9344-6fbb4e72b31b', 'eddd86af-b937-42dc-8906-faaec1681496', 'garnish', 'Fresh bean sprouts & lime', 'typical', NULL, 'likely', 'f4f096ff-0583-5199-b39f-cb3fb94a2f50', 'garnish with the remaining bean sprouts and lime quarters', NULL),
    ('peking-duck', '7503d7a5-3969-4c1d-8af7-fbf09f70cbf5', '1d2b36f4-0e39-4e93-920e-c0a5da7002f2', 'carrier', 'Steamed pancakes', 'essential', 'Beijing', 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06', 'Pancakes are taken from a stack in a bamboo steamer', NULL),
    ('pho-vietnamese', 'a2ad32ba-f873-4736-b020-77892652f00c', 'ed87c09c-fb03-4c2c-af75-0f3835321923', 'side', 'Quẩy (fried dough sticks)', 'regional', 'Hanoi', 'documented', '177e2797-b53b-5644-8eee-2513692b86c3', 'ăn kèm với quẩy', NULL),
    ('pierogi', 'ebc557c4-de7a-4b06-bbe1-36ee898af86e', 'b2ada13a-ad8c-42b6-8a31-876078a106f5', 'garnish', 'Caramelized onion', 'typical', 'Poland', 'likely', 'd81bfd5f-ec9e-5dcb-91ea-5cc59e7c7c7a', 'served boiled with lard, cracklings, or caramelized onion on top', NULL),
    ('ramen', '6047f1a9-3060-4a54-ac91-d88b400ca6c5', '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44', 'side', 'Gyoza (pan-fried dumplings)', 'typical', 'Japan', 'likely', '1124bb46-c369-501b-8d09-278144d88ae9', 'Sides often include gyoza or fried rice', NULL),
    ('risotto-alla-milanese', 'b6ea5d67-4608-4e59-aaa3-d9454781e1e2', '49291b0c-b8f8-54c0-bcae-7142704715a5', 'side', 'Ossobuco alla milanese', 'typical', 'Milan', 'likely', 'cba94f5d-f0d8-5b69-94f9-3ac8ae5e5fb2', 'follow the recipe that sees it served with ossobuco', NULL),
    ('shakshuka', 'a448e136-06bf-485c-965f-4f5da9596ba0', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', 'carrier', 'Crusty bread or challah / pita', 'typical', NULL, 'unverified', NULL, NULL, 'No source found yet.'),
    ('tacos-al-pastor', '6162cb97-02b8-48dc-9ed9-c3d242d5c98e', '10779b56-148d-4c5c-9c54-b90c113c4608', 'garnish', 'Onion, cilantro & pineapple', 'essential', NULL, 'likely', 'd81ac4cf-bcc7-5425-87f5-e11855e14b83', 'shaved spit-roasted pork, pineapple, onion, and cilantro all on top of a cooked corn tortilla', NULL),
    ('tagine-moroccan', '4fa98ea0-5d40-4b24-b896-290b29dd01ea', '3b521d38-14e7-41e4-8a67-269941745dd5', 'carrier', 'Bread', 'typical', 'Morocco', 'likely', 'ee8ed6de-4b38-5555-a4e0-4a9760fa76ee', 'break the bread into small pieces that are dipped in the sauce', NULL),
    ('tom-yum', 'fb9592f6-da79-4c2d-9e2e-806ee5e17dd3', '38faac1f-67f5-43c1-a2cb-77d702cb8068', 'carrier', 'Steamed rice', 'typical', NULL, 'documented', 'ed3e64c7-b9f4-5e99-8558-9366973d94a3', 'The practice of enjoying tomyum kung with steamed rice', NULL);
  CREATE TEMP TABLE gus272_taste_n (slug text PRIMARY KEY, dish_id uuid, flavor_tags text[], texture_tags text[], heat_level text, evidence_status text, source_id uuid, locator text, scope_note text) ON COMMIT DROP;
  INSERT INTO gus272_taste_n VALUES
    ('adobo-filipino', 'e188d7e0-ead3-421b-9ac3-b9086e028042', ARRAY['savory', 'tangy', 'garlicky', 'salty', 'umami']::text[], ARRAY['tender', 'juicy']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('aloo-gobi', '6d15c70e-e2be-453d-9ebf-1eb49e86cc53', ARRAY['savory', 'earthy', 'aromatic', 'spicy']::text[], ARRAY['tender', 'soft']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('american-fried-rice', 'df1bb0c6-0742-41de-96c1-2003a371a99b', ARRAY['savory', 'sweet', 'tangy']::text[], ARRAY['soft', 'crispy']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('arroz-con-pollo', '38287f48-3619-4e1b-84ed-77ccdd2a64dd', ARRAY['savory', 'herbaceous', 'aromatic']::text[], ARRAY['tender', 'juicy']::text[], NULL, 'likely', '74e1d067-4e35-5609-84f7-bdec9b122597', 'succulent chicken parts and savory, fluffy rice', NULL),
    ('ayam-pansuh', '22af9e21-2502-453f-b4b5-51c3a63d451b', ARRAY['aromatic']::text[], ARRAY['tender', 'juicy']::text[], NULL, 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19', 'astonishingly tender and juicy chicken with aromatic gravy', NULL),
    ('baba-ganoush', 'f44a3802-641f-456c-a367-ba3aa7a2556e', ARRAY['smoky', 'tangy', 'garlicky']::text[], ARRAY['creamy']::text[], 'none', 'likely', '116b6432-99d8-516c-9c08-cac7690452a5', 'the smoky, lemony eggplant dip', NULL),
    ('babi-guling', '9dd52cae-111c-50d3-8a9c-41402d4d90fd', ARRAY['savory', 'aromatic', 'spicy', 'rich', 'garlicky']::text[], ARRAY['crispy', 'juicy', 'tender']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('bacalhau-a-bras', '6e48fa42-7245-50c5-a416-147d3d449521', ARRAY['savory', 'salty', 'rich', 'briny']::text[], ARRAY['creamy', 'crispy', 'soft']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('bandeja-paisa', '150fa252-bb02-43d6-8c7d-ea70063c5d26', ARRAY['savory', 'rich', 'salty', 'earthy']::text[], ARRAY['hearty', 'crispy', 'tender']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('bibimbap', '5aad5862-56e9-43e4-998d-e6ebc7e86fbb', ARRAY['savory', 'umami', 'spicy', 'nutty', 'fermented']::text[], ARRAY['tender', 'crunchy', 'crispy']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('biryani-hyderabadi', 'e3187604-124a-4fac-824f-87ed42f3bed9', ARRAY['aromatic', 'savory', 'spicy', 'rich', 'floral']::text[], ARRAY['tender', 'flaky', 'juicy']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('bouillabaisse', 'f828cca2-32e7-4165-b946-cf208d470b76', ARRAY['savory', 'briny', 'aromatic', 'garlicky', 'herbaceous']::text[], ARRAY['brothy', 'silky', 'tender']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('ceviche-peruvian', '7cd32cc0-b366-414e-ab2c-a766320c2d6f', ARRAY['tangy', 'citrusy', 'spicy']::text[], ARRAY[]::text[], NULL, 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8', 'to create a fiery liquor known as leche de tigre', NULL),
    ('chicken-tikka-masala', 'e6b44561-1a88-460f-98dc-020ad7613143', ARRAY['rich', 'savory', 'aromatic', 'tangy', 'smoky']::text[], ARRAY['creamy', 'tender']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('chole-bhature', 'dac9b58e-7190-47bb-983b-ebb4a246819b', ARRAY['savory', 'spicy', 'tangy', 'aromatic', 'earthy']::text[], ARRAY['hearty', 'crispy', 'airy']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('doner-kebab', 'f5fecc6f-cf42-41c2-a5e2-170f09c0ede5', ARRAY['savory', 'smoky', 'rich', 'aromatic']::text[], ARRAY['juicy', 'tender', 'charred']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('doro-wat', '52e7f84f-6aa0-4b53-95dd-274707436c81', ARRAY['spicy', 'rich', 'aromatic']::text[], ARRAY['tender']::text[], 'hot', 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa', 'Rich, fiery, and deeply comforting', NULL),
    ('falafel', '1917ea50-e801-4003-8188-66c5448ce46e', ARRAY['savory', 'herbaceous', 'earthy', 'garlicky', 'aromatic']::text[], ARRAY['crispy', 'crunchy', 'airy']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('goulash-hungarian', '3ec1ea8c-a3e3-4b85-93dc-d36d2111980f', ARRAY['savory', 'rich', 'smoky', 'aromatic', 'earthy']::text[], ARRAY['brothy', 'tender', 'hearty']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('jollof-rice', '497ee0ef-465d-42c7-9bf8-3296ce0a380b', ARRAY['savory', 'smoky', 'spicy', 'tangy', 'aromatic']::text[], ARRAY['tender', 'grainy']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('kimchi-jjigae', '985a120f-7e09-45e9-be22-81828956472a', ARRAY['fermented', 'spicy', 'tangy', 'umami', 'savory']::text[], ARRAY['brothy', 'tender', 'hearty']::text[], 'hot', 'unverified', NULL, NULL, 'No source found yet.'),
    ('moussaka-greek', '00000000-0000-0000-0000-000000000020', ARRAY['savory', 'rich', 'aromatic', 'earthy']::text[], ARRAY['creamy', 'tender', 'hearty']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('nasi-goreng', '9f592080-5ac2-4faf-9f92-449371d436c2', ARRAY['savory', 'smoky', 'sweet', 'garlicky']::text[], ARRAY['tender', 'grainy', 'crispy']::text[], 'regional_spectrum', 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c', 'which emphasizes the savory, salty, and spicy notes', NULL),
    ('pad-thai', 'eddd86af-b937-42dc-8906-faaec1681496', ARRAY['tangy', 'sweet', 'salty']::text[], ARRAY['tender']::text[], NULL, 'likely', 'cf5eec00-c01f-5105-b310-8e785643844a', 'the flavor is spicy and salty-sour-sweet in a balanced proportion', NULL),
    ('paella-valenciana', '8c143316-666b-4c9a-99ee-3cc9864a80d3', ARRAY['savory', 'aromatic', 'earthy']::text[], ARRAY['tender', 'crispy', 'grainy']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('peking-duck', '1d2b36f4-0e39-4e93-920e-c0a5da7002f2', ARRAY['savory', 'sweet', 'aromatic']::text[], ARRAY['crispy', 'juicy', 'tender']::text[], 'none', 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06', 'the fragrance of the meat and skin, the savoury hit of the sauce', NULL),
    ('pho-vietnamese', 'ed87c09c-fb03-4c2c-af75-0f3835321923', ARRAY['savory', 'umami', 'aromatic', 'herbaceous']::text[], ARRAY['brothy', 'silky', 'tender']::text[], 'mild', 'unverified', NULL, NULL, 'No source found yet.'),
    ('pierogi', 'b2ada13a-ad8c-42b6-8a31-876078a106f5', ARRAY['savory', 'rich', 'earthy']::text[], ARRAY['soft', 'tender', 'chewy']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('poutine', '32fcfbcd-4292-42da-bb93-96197e733017', ARRAY['savory', 'rich', 'umami', 'salty']::text[], ARRAY['crispy', 'chewy', 'creamy']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('ramen', '4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44', ARRAY['umami', 'savory', 'rich', 'aromatic', 'salty']::text[], ARRAY['brothy', 'chewy', 'silky']::text[], 'regional_spectrum', 'unverified', NULL, NULL, 'No source found yet.'),
    ('rendang', 'cb8e6e4b-e4d7-55b8-930a-7ae8f3ae75f7', ARRAY['rich', 'aromatic', 'spicy']::text[], ARRAY['tender']::text[], 'hot', 'likely', '0a573596-dbff-5945-9e68-6b389638919b', 'tender meat with a thick, rich, and dark sauce', NULL),
    ('risotto-alla-milanese', '49291b0c-b8f8-54c0-bcae-7142704715a5', ARRAY['rich', 'savory', 'aromatic', 'floral', 'umami']::text[], ARRAY['creamy', 'velvety', 'tender']::text[], 'none', 'unverified', NULL, NULL, 'No source found yet.'),
    ('shakshuka', 'edfdcdc6-bc62-5fd2-89fd-21cff974d371', ARRAY['tangy', 'savory', 'smoky', 'spicy', 'garlicky']::text[], ARRAY['soft', 'creamy', 'juicy']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('tacos-al-pastor', '10779b56-148d-4c5c-9c54-b90c113c4608', ARRAY['savory', 'smoky', 'tangy', 'sweet', 'spicy', 'aromatic']::text[], ARRAY['juicy', 'charred', 'tender']::text[], 'medium', 'unverified', NULL, NULL, 'No source found yet.'),
    ('tagine-moroccan', '3b521d38-14e7-41e4-8a67-269941745dd5', ARRAY['savory', 'rich', 'sweet']::text[], ARRAY['tender', 'juicy']::text[], NULL, 'likely', '6d6c3e8f-4a2f-5503-9fa3-9b15cde1a7ff', 'the harmonious blending of sweet and savory', NULL),
    ('tom-yum', '38faac1f-67f5-43c1-a2cb-77d702cb8068', ARRAY['sour', 'aromatic', 'herbaceous', 'spicy', 'citrusy']::text[], ARRAY['brothy']::text[], 'mild', 'documented', '03474d90-38ed-5492-9fe6-a5f26b7dd1e4', 'ปัจจุบันต้มยํากุ้งเป็นอาหารประเภทแกงประจําชาติไทย ที่ชาวต่างชาตินิยมมากที่สุด เพราะมีคุณค่าทางอาหารสูง มีรสเผ็ดไม่มาก แต่มีกลิ่นหอมจากพืชผักสมุนไพร ที่ช่วยขับเลือดลมให้เดินสะดวก ทําให้มีสุขภาพแข็ง', NULL);

  -- WHICH DATABASE IS THIS? Live has these entries under these ids. A new
  -- database has them from 0079 under other ids, and has not all the dishes:
  -- there they are found by dish, role and label.
  SELECT count(*) > 0 INTO v_live FROM public.dish_accompaniments x JOIN gus272_acc_o o ON o.id = x.id AND o.dish_id = x.dish_id;
  IF NOT v_live THEN
    CREATE TEMP TABLE gus272_here ON COMMIT DROP AS
      SELECT DISTINCT ON (o.slug) o.slug, d.id AS dish_id, x.id
        FROM gus272_acc_o o JOIN gus272_acc_n n USING (slug) JOIN public.dishes d ON d.slug = o.slug
        JOIN public.dish_accompaniments x ON x.dish_id = d.id AND x.role = o.role AND x.label IN (o.label, n.label)
       WHERE (x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (o.label, o.frequency, o.region_note, o.evidence_status, o.source_id, o.locator, o.scope_note)
          OR (x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (n.label, n.frequency, n.region_note, n.evidence_status, n.source_id, n.locator, n.scope_note)
       ORDER BY o.slug, (x.label = n.label) DESC;
    UPDATE gus272_acc_o t SET id = h.id, dish_id = h.dish_id FROM gus272_here h WHERE h.slug = t.slug;
    UPDATE gus272_acc_n t SET id = h.id, dish_id = h.dish_id FROM gus272_here h WHERE h.slug = t.slug;
    DELETE FROM gus272_acc_o WHERE slug NOT IN (SELECT slug FROM gus272_here);
    DELETE FROM gus272_acc_n WHERE slug NOT IN (SELECT slug FROM gus272_here);
    CREATE TEMP TABLE gus272_taste_here ON COMMIT DROP AS
      SELECT o.slug, d.id AS dish_id
        FROM gus272_taste_o o JOIN gus272_taste_n n USING (slug) JOIN public.dishes d ON d.slug = o.slug
        JOIN public.dish_sensory_profiles x ON x.dish_id = d.id
       WHERE (x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (o.flavor_tags, o.texture_tags, o.heat_level, o.evidence_status, o.source_id, o.locator, o.scope_note)
          OR (x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (n.flavor_tags, n.texture_tags, n.heat_level, n.evidence_status, n.source_id, n.locator, n.scope_note);
    UPDATE gus272_taste_o t SET dish_id = h.dish_id FROM gus272_taste_here h WHERE h.slug = t.slug;
    UPDATE gus272_taste_n t SET dish_id = h.dish_id FROM gus272_taste_here h WHERE h.slug = t.slug;
    DELETE FROM gus272_taste_o WHERE slug NOT IN (SELECT slug FROM gus272_taste_here);
    DELETE FROM gus272_taste_n WHERE slug NOT IN (SELECT slug FROM gus272_taste_here);
    IF NOT EXISTS (SELECT 1 FROM gus272_acc_o) AND NOT EXISTS (SELECT 1 FROM gus272_taste_o) THEN
      RAISE NOTICE 'gus-272: none of these rows is in this database -- skipped cleanly';
      RETURN;
    END IF;
  END IF;

  -- THE GUARD, for live. Every row must be there, the way it was on 2026-12-29
  -- or the way this file leaves it. Anything else stops the migration, and
  -- nothing is written.
  SELECT string_agg(what, ', ') INTO v_bad FROM (
    SELECT 'side dish of ' || o.slug || ' ' || o.id AS what FROM gus272_acc_o o JOIN gus272_acc_n n USING (slug)
      LEFT JOIN public.dish_accompaniments x ON x.id = o.id AND x.dish_id = o.dish_id
     WHERE x.id IS NULL
        OR ((x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS DISTINCT FROM (o.label, o.frequency, o.region_note, o.evidence_status, o.source_id, o.locator, o.scope_note)
        AND (x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS DISTINCT FROM (n.label, n.frequency, n.region_note, n.evidence_status, n.source_id, n.locator, n.scope_note))
    UNION ALL
    SELECT 'taste of ' || o.slug FROM gus272_taste_o o JOIN gus272_taste_n n USING (slug)
      LEFT JOIN public.dish_sensory_profiles x ON x.dish_id = o.dish_id
     WHERE x.dish_id IS NULL
        OR ((x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS DISTINCT FROM (o.flavor_tags, o.texture_tags, o.heat_level, o.evidence_status, o.source_id, o.locator, o.scope_note)
        AND (x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS DISTINCT FROM (n.flavor_tags, n.texture_tags, n.heat_level, n.evidence_status, n.source_id, n.locator, n.scope_note))) b;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'gus-272: rows I do not know: %', v_bad;
  END IF;

  -- The ten sources that are new for an entry. Live has eight of them from the
  -- depth bundles. The other two (Lebanese Baba Ganoush; Babi Guling of
  -- bali.com) are in the bundles of baba-ganoush and babi-guling, which were
  -- merged but never applied to live, so they come in here, word for word as
  -- the bundles have them. A new database may have none of the ten.
  INSERT INTO public.sources (id, source_type, source_class, title, url, language, citation_text) VALUES
    ('5f7d63f5-2aca-5aca-bc83-f472757297a4', 'web', 'S5', 'Lebanese Baba Ganoush', 'https://streamofflavors.com/recipes/lebanese-baba-ganoush/', 'en', 'Lebanese Baba Ganoush. Stream of Flavors.'),
    ('a5ec684d-bd0e-52bc-b879-a1fdfdd1e6c9', 'web', 'S5', 'Babi Guling – Guling Celeng (Suckling Pig)', 'https://bali.com/bali-travel-guide/food-dishes-venues/recipes-bali-food/meat-dishes/babi-guling-guling-celeng-suckling', 'en', 'Babi Guling – Guling Celeng (Suckling Pig). Bali.com.'),
    ('ef668c61-2602-5880-8b8e-527f8727e5c9', 'web', 'S2', 'Irreverence and Recreation of ‘Bacalhau’, the Portuguese Faithful Friend', 'https://brill.com/display/book/9781848884496/BP000003.xml', 'en', NULL),
    ('790bcc5b-6b52-59ab-8390-010918dd7ca1', 'web', 'S5', 'The rich history and flavours of Delhi''s iconic chhole bhature', 'https://timesofindia.indiatimes.com/city/delhi/the-rich-history-and-flavours-of-delhis-iconic-chhole-bhature/articleshow/124800727.cms', 'en', NULL),
    ('574b19d7-c25f-5530-b2f1-806c2abd8fa5', 'web', 'S3', 'The origin and character of Chongqing hot pot', 'https://m.ccas.com.cn/site/content/102759.html', 'zh', NULL),
    ('960c2c41-539b-5bad-b9fa-25ae45dbddc2', 'web', 'S5', 'Türkiye no longer seeks döner kebab bid in EU — Hürriyet Daily News', 'https://www.hurriyetdailynews.com/turkiye-no-longer-seeks-doner-kebab-bid-in-eu-214023', 'en', NULL),
    ('231c662d-e774-51b2-8f75-b3ea9fa4d02b', 'web', 'S4', 'Ta''ameya (Egyptian Falafel) — South Asian IBD Alliance (SAIA)', 'https://saia-gi.org/recipes-gut-masala/browse-recipes/taameya-egyptian-falafel/', 'en', NULL),
    ('507095f3-de64-524f-b074-be68d7808a2f', 'web', 'S1', 'JKKN Pemetaan Budaya — LAKSA JOHOR', 'https://pemetaanbudaya.jkkn.gov.my/senibudaya/detail/1028', 'ms', NULL),
    ('cba94f5d-f0d8-5b69-94f9-3ac8ae5e5fb2', 'web', 'S3', 'Ricetta Risotto alla Milanese', 'https://www.in-lombardia.it/index%2ephp/en/visiting-lombardy/food-and-wine-tourism-lombardy/today-s-recipe/ricetta-risotto-alla-milanese', 'en', NULL),
    ('ed3e64c7-b9f4-5e99-8558-9366973d94a3', 'article', 'S1', 'ต้มยำกุ้ง (Tomyum kung) — หนังสือชุดองค์ความรู้มรดกภูมิปัญญาทางวัฒนธรรมต้มยำกุ้ง (Intangible Cultural Heritage Knowledge Book), 27 pp.', 'https://ich-thailand.org/api/v1/uploads/unsorted/20241111102615_aw_tomyumkung_170x215_mm.pdf', 'th', NULL)
  ON CONFLICT DO NOTHING;
  IF EXISTS (SELECT 1 FROM gus272_acc_n n WHERE n.source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.sources s WHERE s.id = n.source_id)) THEN
    RAISE EXCEPTION 'gus-272: a source it needs is missing';
  END IF;

  UPDATE public.dish_accompaniments x
     SET label = t.label, frequency = t.frequency, region_note = t.region_note, evidence_status = t.evidence_status, source_id = t.source_id, locator = t.locator, scope_note = t.scope_note, updated_at = now()
    FROM gus272_acc_o f JOIN gus272_acc_n t ON t.id = f.id
   WHERE x.id = f.id AND x.dish_id = f.dish_id AND (x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (f.label, f.frequency, f.region_note, f.evidence_status, f.source_id, f.locator, f.scope_note);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_sensory_profiles x
     SET flavor_tags = t.flavor_tags, texture_tags = t.texture_tags, heat_level = t.heat_level, evidence_status = t.evidence_status, source_id = t.source_id, locator = t.locator, scope_note = t.scope_note, updated_at = now()
    FROM gus272_taste_o f JOIN gus272_taste_n t ON t.dish_id = f.dish_id
   WHERE x.dish_id = f.dish_id AND (x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (f.flavor_tags, f.texture_tags, f.heat_level, f.evidence_status, f.source_id, f.locator, f.scope_note);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- The rebuild notice, only when this run changed something.
  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now()
     WHERE id IN (SELECT dish_id FROM gus272_acc_n UNION SELECT dish_id FROM gus272_taste_n);
  END IF;
  RAISE NOTICE 'gus-272: % change(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  SELECT count(*) INTO v_n FROM public.dish_accompaniments x JOIN gus272_acc_n n ON n.id = x.id
   WHERE (x.label, x.frequency, x.region_note, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (n.label, n.frequency, n.region_note, n.evidence_status, n.source_id, n.locator, n.scope_note);
  IF v_n <> (SELECT count(*) FROM gus272_acc_n) OR (v_live AND v_n <> 34) THEN
    RAISE EXCEPTION 'P1: only % entries are as they should be', v_n;
  END IF;
  v_passed := v_passed + 1;

  SELECT count(*) INTO v_n FROM public.dish_sensory_profiles x JOIN gus272_taste_n n ON n.dish_id = x.dish_id
   WHERE (x.flavor_tags, x.texture_tags, x.heat_level, x.evidence_status, x.source_id, x.locator, x.scope_note) IS NOT DISTINCT FROM (n.flavor_tags, n.texture_tags, n.heat_level, n.evidence_status, n.source_id, n.locator, n.scope_note);
  IF v_n <> (SELECT count(*) FROM gus272_taste_n) OR (v_live AND v_n <> 36) THEN
    RAISE EXCEPTION 'P2: only % taste profiles are as they should be', v_n;
  END IF;
  v_passed := v_passed + 1;

  -- Without a source it is unverified; with one it has the sentence.
  IF EXISTS (SELECT 1 FROM public.dish_accompaniments x JOIN gus272_acc_n n ON n.id = x.id
              WHERE (x.source_id IS NULL) <> (x.evidence_status = 'unverified') OR (x.source_id IS NULL) <> (x.locator IS NULL))
     OR EXISTS (SELECT 1 FROM public.dish_sensory_profiles x JOIN gus272_taste_n n ON n.dish_id = x.dish_id
              WHERE (x.source_id IS NULL) <> (x.evidence_status = 'unverified') OR (x.source_id IS NULL) <> (x.locator IS NULL)) THEN
    RAISE EXCEPTION 'P3: a status does not fit its source';
  END IF;
  v_passed := v_passed + 1;

  -- No taste word was added.
  IF EXISTS (SELECT 1 FROM public.dish_sensory_profiles x JOIN gus272_taste_o o ON o.dish_id = x.dish_id
              WHERE NOT (x.flavor_tags <@ o.flavor_tags AND x.texture_tags <@ o.texture_tags)) THEN
    RAISE EXCEPTION 'P4: a taste word was added';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS272_TABLE_AND_TASTE_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
