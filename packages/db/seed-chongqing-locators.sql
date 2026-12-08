-- The Chongqing locator fixture.
--
-- `gus-253` rewrites the `source_locator` of eleven Chongqing
-- culture items and venues from a DESCRIPTION of a passage into
-- the passage itself.
--
-- The CI database is a FIXTURE of 25 dishes, and
-- 'chongqing-hot-pot' is not among them. So without this
-- fixture the migration would find no rows, report "rewrote 0
-- locator(s)", and PASS -- while the rewrite, which is the
-- entire point of the migration, went untested.
--
-- `scripts/check-ci-markers.sh` only rejects a NON-ZERO failed
-- count, so a "0 passed, 0 failed -- skipped cleanly" line is
-- ACCEPTED and the run goes GREEN having proved nothing. That is
-- the trap `gus-251` and `gus-252` fell into.
--
-- WHAT THIS CREATES
-- ------------------
-- The eleven keyed rows, with the DESCRIPTIVE locators they
-- carry on live. The migration replaces those; the fixture is
-- what gives it something to replace.
--
-- The ids are the DERIVED ids -- uuid5 of the bundle's canonical
-- key -- because that is the id the migration's UPDATE names. A
-- row with any other id would simply not be found.
--
-- The dish is the one `seed-chongqing-journey.sql` creates, and
-- the source is the one it creates too, so the two fixtures
-- compose whichever runs first.
--
-- The values are PULLED, not typed: the descriptive locators
-- come from the copy of live and the verbatim ones from the
-- bundle. A hand-typed character in either would be a
-- character that does not match, and the migration would then
-- write a locator that does not resolve.
--
-- The dish is 'draft', so it is invisible to the API's dish
-- list and cannot change what CI asserts.
--
-- The venue rows do NOT name `confidence`: live's
-- `dish_venues` has that column, but the CI CHAIN's does not
-- yet, so a fixture that named it would fail on CI with
-- "column confidence of relation dish_venues does not exist" --
-- and a fixture that fails is a fixture that never loads, so
-- the migration would find nothing to rewrite and the step
-- would prove nothing. The fixture names only the columns that
-- BOTH shapes have.
--
-- `source_locator` is the column the migration reads and writes,
-- so it is the only one that matters here.

BEGIN;

-- The dish. 'draft', so it never appears in the API's list.
INSERT INTO dishes (
  id, slug, canonical_name, short_description, long_description,
  status, created_by, last_edited_by
)
VALUES (
  '00000000-0000-0000-0000-000000000316'::uuid,
  'chongqing-hot-pot',
  'Chongqing hot pot',
  'A Sichuanese hot pot whose roots are contested.',
  'CI fixture dish for the Chongqing culture items and venues whose descriptive source locators the reader-text migration rewrites.',
  'draft',
  'ci-fixture',
  'ci-fixture'
)
ON CONFLICT (id) DO NOTHING;

-- The source the rows point at. It is the source
-- `seed-chongqing-journey.sql` already creates, so the two
-- fixtures share one source row and cannot collide.
INSERT INTO sources (
  id, source_type, title, citation_text, language, reliability,
  created_at, created_by
)
VALUES (
  '00000000-0000-0000-0000-000000000327'::uuid,
  'web',
  'The source of China''s mala hot pot is Chongqing',
  '中国麻辣火锅的源头在重庆',
  'zh',
  'secondary',
  now(),
  'ci-fixture'
)
ON CONFLICT (id) DO NOTHING;

-- The eleven rows.
--
-- Each row carries the DESCRIPTIVE locator it has on live, so
-- the migration's BEFORE proof sees the state it expects and
-- its write has real work to do.
-- ── the culture items ──
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '9ade8226-5db0-5fe3-84c4-6378ec89e52f'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'occasion',
  'Chongqing city',
  '抗战时期 (1937-1945)',
  'The war years were the dish''s first golden period.',
  'A museum account; it names three old brands and says nothing about how many people ate there.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the passage beginning 抗战时期，国府西迁，火锅迎来了第一个黄金时段, which names the old brands 云龙火锅、一四一、夜光杯',
  'zh',
  '重庆中国三峡博物馆'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '6fcc81ee-9e07-510a-ae75-7f356a424ada'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing city',
  '2015 (source publication)',
  'The condiments were many, and each diner mixed their own.',
  'It lists the components and does not establish a fixed recipe or a standard number.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the sentence beginning 附属重庆火锅的味碟也很多，可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成，将烫好的菜品蘸着吃',
  'zh',
  '中国烹饪协会 page, text credited to 人民网'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  'def05340-322b-53a5-95c9-27fd67d4f09b'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing city, a wartime newspaper for people relocated from the lower Yangtze',
  '1938 (summer)',
  'The tripe was washed, scalded in boiling water and cut into fine strips, then dipped briefly into the spiced pot.',
  'It is the earliest newspaper record of the dish, and it says nothing about the form of the pot.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the passage beginning 早在李劼人先生之前约10年，即有一份移渝报刊于1938年夏以《毛肚子——重庆食品介绍之七》一文, which quotes the 1938 notice describing the tripe as 牛腹内的毛肚, washed and scalded in boiling water then cut into fine strips, and briefly dipped into the spiced pot, 又脆又有味',
  'zh',
  'the 1938 newspaper notice 《毛肚子——重庆食品介绍之七》, quoted by 林文郁 in 重庆晨报'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '986d0762-6219-5296-b3b8-2c416801a57b'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing city, the stall and the table',
  '民国23年 (1934) to 抗战时期',
  'At the table the diner mixed the broth and the dip to their own taste.',
  'It describes the practice; it does not date the change.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the passage beginning 抗战时期，国府西迁，火锅迎来了第一个黄金时段, which records 泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合',
  'zh',
  '重庆中国三峡博物馆'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '794cf3ad-cc4f-5a05-9194-e23094caf84d'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing, the wharf and the back lanes',
  'Republic era',
  'Friends gathered round the pot, and the pot was the reason they stayed.',
  'It describes the practice across the Republic era and does not date it more precisely.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the sentence beginning 火锅得以从码头、陋巷登上大雅之堂的原因主要是味美实惠，用料讲究，氛围和谐, which records 亲朋好友可以围炉而坐',
  'zh',
  '重庆市地方志办公室, 摘编自 重庆市文化和旅游研究院《渝味》'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '21db5b6c-b958-5fda-a8b2-7e34c57566ab'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing, the wharf and the street stalls',
  'late Qing to early Republic',
  'At the stall the diner cooked their own slices and dipped them in sesame paste and garlic.',
  'It does not establish that the street form preceded the shop form.',
  'S3',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the paragraph beginning 毛肚火锅起源于清末民初, which describes the raw sliced offal on dishes, the clay stove and the boiling broth, the diner choosing a compartment and cooking their own slices, the sesame paste and garlic served with the tripe, and the price',
  'zh',
  '中国烹饪协会 page, text credited to 人民网'
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_culture_items (
  id, dish_id, kind, place_label, period_label, label,
  scope_note, evidence_kind, confidence, source_id,
  source_locator, source_language, attributed_to
)
VALUES (
  '66005db3-e395-5611-a4f6-c5ff3434d90f'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  'serving',
  'Chongqing, 较场坝 (Jiaochangba open ground)',
  'before 1921, and after',
  'An early shared pot: a divided tin pan of eight compartments over a small stove, one diner to a cell.',
  'The 1949 article it quotes does not date the form more precisely than this.',
  'S6',
  'likely',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the 1949 article 《毛肚火锅源流》 quoted in the 1949 article: the description of the eight-compartment pan over a small stove, each diner taking one compartment, the price of eight slices of beef for one copper cash, and the counting of the diners by the tokens of string they left',
  'zh',
  '林文郁, 《毛肚火锅源流》, 1949, quoted in the 1938 newspaper notice'
)
ON CONFLICT (id) DO NOTHING;

-- ── the venues ──
INSERT INTO dish_venues (
  id, dish_id, name, name_gloss, place_label, role,
  years_label, source_id, source_locator, status,
  status_source_id, status_checked_at
)
VALUES (
  'e1d1ff2b-6cd2-501a-94c9-73b13b93bb54'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  '地下之城老火锅',
  'The ''Underground City'' old hot pot',
  'Chongqing, 两江新区 (Liangjiang New Area)',
  'long_standing',
  '2026 (in the current report)',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the paragraph beginning 室外热浪滚滚，位于重庆两江新区的“地下之城老火锅”却自有一方清凉天地, with the caption 8月10日，在重庆市两江新区，外国游客在“地下之城老火锅”品尝火锅',
  'open as of Aug 2026',
  '00000000-0000-0000-0000-000000000327'::uuid,
  '2026-08-10T00:00:00+00:00'::timestamptz
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_venues (
  id, dish_id, name, name_gloss, place_label, role,
  years_label, source_id, source_locator, status,
  status_source_id, status_checked_at
)
VALUES (
  'd7b627fa-677c-5721-84cb-334e39cc72a3'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  '较场口街边马姓老妪的毛肚火锅',
  'The tripe hot pot of the old woman surnamed Ma on Jiaochangkou street',
  'Chongqing, 较场口 (Jiaochangkou)',
  'early_recorded',
  '抗战时期 (1937-1945)',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'para. 2, the closing sentence beginning 直到抗战时期，较场口街边仍有一马姓老妪开一家专供应毛肚的正宗毛肚火锅',
  'status not checked',
  '00000000-0000-0000-0000-000000000327'::uuid,
  NULL
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_venues (
  id, dish_id, name, name_gloss, place_label, role,
  years_label, source_id, source_locator, status,
  status_source_id, status_checked_at
)
VALUES (
  'ed1972ee-c4ea-5e79-a78f-0cfdb9f6f888'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  '重庆市九龙坡区火锅博物馆',
  'The Chongqing hot pot museum, Jiulongpo',
  'Chongqing, 九龙坡区 (Jiulongpo District)',
  'credited_with',
  'first reported in a 2015 visit (the source date); no opening date is given',
  '00000000-0000-0000-0000-000000000327'::uuid,
  'the opening paragraph, the sentence beginning 然而，在你享受饕餮美食的时候，关于火锅你又了解多少呢？记者日前走访了位于重庆市九龙坡区的火锅博物馆',
  'status not checked',
  '00000000-0000-0000-0000-000000000327'::uuid,
  NULL
)
ON CONFLICT (id) DO NOTHING;
INSERT INTO dish_venues (
  id, dish_id, name, name_gloss, place_label, role,
  years_label, source_id, source_locator, status,
  status_source_id, status_checked_at
)
VALUES (
  '0604fb52-f293-54f2-a352-aa70d2f89583'::uuid,
  '00000000-0000-0000-0000-000000000316'::uuid,
  '马记老正兴（马氏兄弟火锅店）',
  'Ma Ji Lao Zhengxing — the Ma brothers'' hot pot shop',
  'Chongqing, 宰房街 / 下宰房街, 南纪门 (now under the Yangtze River Bridge)',
  'credited_with',
  '1926 (民国十五年)',
  '00000000-0000-0000-0000-000000000327'::uuid,
  's01-difangzhi, para. 2, the sentence beginning 民国十五年（公元1926年）, 宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店; s03-ccas-renminwang, para. 2, the sentence beginning 至于纯粹地道的毛肚火锅，据老重庆们回忆，出现于民国十五年前后，发源地不是江北而是下半城南纪门的宰房街（现长江大桥桥坎下）; s04-chinanews-nieganru, the interview section headed 重庆火锅最早起源于哪里？码头边的“水八块”, the sentences beginning 据他介绍，当时重庆南纪门川道拐回民马氏开了一家宰坊街 and 在当时，住在南纪门附近的马氏兄弟某日看见并品尝后，将其引入店堂，取店名为“马记老正兴”; s07-3gmuseum-huoguo, 第二单元 山城漫步, the 火锅店 panel, the sentence beginning 真正的重庆毛肚火锅出现于民国十五年(1926年)前后。有两个姓马的回民兄弟',
  'status not checked',
  '00000000-0000-0000-0000-000000000327'::uuid,
  NULL
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
