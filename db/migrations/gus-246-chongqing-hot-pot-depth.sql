-- gus-246: the Chongqing full-depth pilot -- the 21 canonical sources and
-- the curated depth rows for one dish.
--
-- The pilot (docs/research-pilot-phase5/) researched Chongqing hot pot to
-- full depth: 21 sources, 9 statements, 9 history chapters, 2 movements,
-- an anatomy, a recipe candidate and the depth rows for the four depth
-- tables that gus-243 creates.
--
-- What this migration holds:
--
--   21 sources        the canonical source set, seeded with their tier,
--                     their original-language title and their reliability
--   8 culture items   the ceiling from the work order
--   5 venues          the ceiling from the work order
--   8 name forms      the ceiling from the work order
--   6 stories         the ceiling from the work order
--
-- The rules this migration follows, and why each one is what it is:
--
-- 1. THE SOURCES AND THE ROWS THAT CITE THEM GO IN ONE TRANSACTION.
--    The depth rows cite sources by the pilot's canonical ids
--    (s01-difangzhi, s02-cqcb-linwenyu, ...). Seeding the sources here,
--    in the same transaction as the rows, means a depth row can never
--    land pointing at a source that does not exist -- the FK would
--    refuse it, and the whole transaction would roll back together.
--
-- 2. EVERY ROW ID IS DERIVED, NOT RANDOM.
--    Each id is uuid_generate_v5 over a fixed namespace and the row's
--    canonical key ('culture:0', 'venue:2', ...). So the file is
--    reproducible: a re-run addresses the SAME rows, and
--    ON CONFLICT (id) DO NOTHING makes the re-run a no-op. A migration
--    with random ids would DOUBLE every row on a second run.
--
-- 3. THE CURATED BUDGETS ARE CEILINGS, NOT TARGETS.
--    The work order set culture at most 8, venues at most 5, name forms
--    at most 8 and stories at most 6. The culture candidate pool held 28
--    usable rows and 17 unsupported claims; the surplus research stays
--    in docs/research-pilot-phase5/chongqing-hot-pot-depth/depth-culture.md
--    as research and does not become rows.
--
-- 4. THE MA BROTHERS' SHOP IS ONE VENUE, NOT FOUR.
--    Four sources attest it (s01, s03, s04, s07). dish_venues has one
--    source column and no source join table, so the venue's
--    source_locator carries all four attestations and source_id carries
--    the primary one. Its founding IS contested -- 江北 against the
--    宰房街 slaughterhouse street -- and that dispute lives in the story
--    rows, where every account is shown with no winner.
--
-- 5. NO VENUE CLAIMS A STATUS.
--    The standard allows 'open as of <date>' only on the evidence of a
--    current primary source: the venue's own site, an official business
--    register, or press from the last 12 months. No source in the pilot
--    set meets that bar, so all five venues carry 'status not checked'
--    and a NULL status_checked_at. A stale 'open as of 2022-04-15' is
--    not a status, it is a date.
--
-- 6. NOTHING IS DELETED OR ALTERED.
--    This migration only inserts. The tables, their constraints and every
--    row in them are left exactly as they were.
--
-- What is NOT in this file:
--
--   the seven ingredient catalogue rows (beef-tallow, sichuan-pepper,
--   chilli, beef-powder, msg, sugar, compound-spice) -- those are a
--   separate catalogue migration, and they touch the ingredient
--   catalogue's identity rules rather than this dish's depth rows;
--
--   the record itself (the statements, the history chapters, the
--   movements, the places) -- the record is applied through the normal
--   Atlas writer path, not through a migration;
--
--   the ledger row -- docs/RULES.md Rule 1a: the apply procedure writes
--   public.gus_migrations_applied with this file's SHA-256.
--
-- THE FIXTURE
-- -----------
-- The CI chain builds a FIXTURE database of 25 dishes and
-- 'chongqing-hot-pot' is not among them. The migration recognises the
-- state, writes NOTHING -- not even the 21 sources, which belong to this
-- pilot -- and exits cleanly. It still REPORTS the marker, because
-- scripts/check-ci-markers.sh treats a gate that did not report as a
-- gate that did not run.
--
-- THE DISH
-- -------
-- a0967733-3c52-42c4-ad3f-dc1d06b5958e is the live id of
-- 'chongqing-hot-pot'.

BEGIN;

-- ===========================================================================
-- THE WITNESS, THE WRITES AND THE PROOFS
-- ===========================================================================
DO $$
DECLARE
  v_dish_present int;
  v_passed int := 0;
  v_count int;
  v_bad int;
BEGIN
  SELECT count(*) INTO v_dish_present
    FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';

  IF v_dish_present = 0 THEN
    RAISE NOTICE 'GUS246_DEPTH_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the dish chongqing-hot-pot';
    RETURN;
  END IF;

  -- =========================================================================
  -- 1. THE 21 CANONICAL SOURCES
  -- =========================================================================
  --
  -- ON CONFLICT (id) DO NOTHING: the id IS the natural key here, because it
  -- is derived from the canonical source id. A re-run of this file finds
  -- every row present and writes nothing.
  --
  -- The canonical id lives in citation_text alongside the original-language
  -- title, prefixed with the canonical id, so a reader and the next writer
  -- can find the row by the id the record uses.
  --
  -- reliability: a tier of S1, S2 or S3 is a primary or scholarly source
  -- and is recorded as 'primary'; S5 and S6 are secondary.
  INSERT INTO sources (
    id, source_type, title, authors, year, publisher, url, citation_text,
    language, reliability, created_at, created_by, source_class,
    source_classed_at, source_classed_by
  ) VALUES
    ('1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 'web', 'Chongqing intangible heritage: Chongqing hot pot', ARRAY['重庆市地方志办公室 / 重庆市文化和旅游研究院']::text[],
   2024, '重庆市地方志办公室', 'https://dfz.cq.gov.cn/zqlswh/rwby_417819/202412/t20241219_13907530.html', '[s01-difangzhi] 【重庆非遗】重庆火锅', 'zh',
   'primary', now(), 'Hermes', 'S3'::source_class, now(), 'Hermes'),
  ('9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'web', 'The source of China''s mala hot pot is Chongqing', ARRAY['林文郁']::text[],
   2023, '重庆晨报', 'https://epaper.cqcb.com/html/202304/22/content_411703.html', '[s02-cqcb-linwenyu] 中国麻辣火锅的源头在重庆', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes'),
  ('574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'web', 'The origin and character of Chongqing hot pot', ARRAY['中国烹饪协会 (text credited to 人民网)']::text[],
   2015, '中国烹饪协会', 'https://m.ccas.com.cn/site/content/102759.html', '[s03-ccas-renminwang] 重庆火锅的起源特色', 'zh',
   'primary', now(), 'Hermes', 'S3'::source_class, now(), 'Hermes'),
  ('c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'web', 'The hot pot museum director on N hot pot stories', ARRAY['陈舒; 刘恩黎']::text[],
   2016, '中国新闻网 / 新华网重庆', 'https://www.chinanews.com.cn/m/cul/2016/07-16/7941683.shtml', '[s04-chinanews-nieganru] 火锅博物馆馆主告诉你：关于火锅的N个故事', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes'),
  ('7468f731-e080-508b-8a39-b2b65379a040'::uuid, 'web', 'Summer food hunt: hot pot is hot in the furnace city', ARRAY['赵佳乐; 杨仕彦']::text[],
   2026, '新华网', 'https://www.news.cn/20260821/a22206d45a3b4cc2a7de234347461e73/c.html', '[s05-xinhua-2026] 夏日寻味记丨“火炉”城里火锅热', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes'),
  ('3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, 'web', 'Chongqing: the road of the city', ARRAY['重庆中国三峡博物馆']::text[],
   2014, '重庆中国三峡博物馆', 'https://www.3gmuseum.cn/web/article/1430008527383924736/web/content_1430008527383924736.html', '[s07-3gmuseum-huoguo] 重庆：城市之路', 'zh',
   'primary', now(), 'Hermes', 'S3'::source_class, now(), 'Hermes'),
  ('5aaeed73-b87e-5065-9570-a99fa8b8d592'::uuid, 'web', 'Chongqing hot pot', ARRAY['重庆市文化和旅游发展委员会']::text[],
   2024, '重庆市文化和旅游发展委员会', 'https://whlyw.cq.gov.cn/zjwl/szq/zqms/202411/t20241111_13787035.html', '[s08-cq-whlyw] 重庆火锅', 'zh',
   'primary', now(), 'Hermes', 'S3'::source_class, now(), 'Hermes'),
  ('13a96cc6-8d39-5259-ac75-cc549e2bd594'::uuid, 'article', 'Chongqing hot pot: the best pot under heaven', ARRAY['蓝勇']::text[],
   2014, '《中国国家地理》 2014年第02期', 'https://www.dili360.com/cng/article/p5350c3d60a64791.htm', '[s09-cng-lanyong] 重庆火锅 / 天下第一锅', 'zh',
   'secondary', now(), 'Hermes', 'S5'::source_class, now(), 'Hermes'),
  ('c5704537-289f-5d66-b904-2b5ef6e37cfe'::uuid, 'web', 'The global spread of the capsicum', ARRAY['张箭']::text[],
   2021, '中国历史研究院', 'http://hrczh.cass.cn/lszg/lszg_sgwx/202502/t20250218_5846895.shtml', '[s10-cass-zhangjian] 辣椒在全球的传播', 'zh',
   'primary', now(), 'Hermes', 'S3'::source_class, now(), 'Hermes'),
  ('0f63e197-44b5-52d3-8735-493dc5d94b21'::uuid, 'article', 'Production, sales and trade: the commodification of the capsicum in modern times', ARRAY['于帅; 王思明']::text[],
   2022, '《农业考古》 2022年第03期 pp.173–180', 'https://nose.cbpt.cnki.net/portal/journal/portal/client/paper/ff26ae099e2ac8536e8d0fec1ceebc3d', '[s11-nongyekaogu-yushuai] 产销与贸易：近代辣椒的商品化发展', 'zh',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('4e11cbca-789f-561e-aef9-7b83dda3db74'::uuid, 'web', 'The taste of the spicy in the Ming and Qing', ARRAY['姚伟钧']::text[],
   2024, '《光明日报》', 'https://news.gmw.cn/2024-05/10/content_37313613.htm', '[s12-gmw-yaoweijun] 明清辣食尚：异域食材与长江饮食文化的融合创新', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes'),
  ('0dcea1eb-794e-584d-a07c-e5992d917fbb'::uuid, 'web', 'On hot pot: how to eat Sichuan-Chongqing hot pot', NULL,
   NULL, 'meiweisichuan.me (unattributed site)', 'https://meiweisichuan.me/cn/gourmet/huoguo/hg_about_cn.html', '[s16-meiweisichuan] 关于火锅 / 火锅的吃法（四川·重庆火锅）', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes'),
  ('8b6b23b9-6245-5c21-99cb-9f68e7ad0af6'::uuid, 'article', 'The historical sources and course of the Chinese hot pot', ARRAY['王猛; 仪德刚']::text[],
   2022, '《农业考古》 2022年第03期', 'http://hrczh.cass.cn/lszg/lszg_sgwx/202502/t20250218_5846942.shtml', '[s18-nongyekaogu-wangmeng] 我国火锅的历史源流', 'zh',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('e34dfa00-05e9-5cdc-a9cd-916d8a787911'::uuid, 'article', 'Place attachment in the ma taste: Sichuan pepper and local feeling', ARRAY['肖坤冰; 李怡婷']::text[],
   2022, '《民族学刊》 2022年第04期 v.13 pp.125–130+144', 'https://mzxk.cbpt.cnki.net/portal/journal/portal/client/paper/dda19f238b3c0aa71ef382b666fcb313', '[s19-minzuxuekan-xiaokunbing] “麻”味中的地方依恋——川渝饮食中的花椒与地方感建构', 'zh',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('94bdd763-99da-5669-8112-4c3f7623c9ac'::uuid, 'article', 'The transformation of Chongqing hot pot seen through food-culture strata', ARRAY['廖新月; 蓝希瑜']::text[],
   2023, '《南宁职业技术学院学报》 2023年第31卷第01期 pp.63–67', 'https://nnzd.cbpt.cnki.net/portal/journal/portal/client/paper/4e914a2a4eac3131bfc6314fec18615f', '[s20-nanningzhiye-liaoxinyue] 从饮食文化层视角看重庆火锅之流变', 'zh',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('c9eddcd7-f5b2-587c-b3a6-72b53d3b7f46'::uuid, 'article', 'The production of beef-tallow mala hot pot base seasoning', ARRAY['宁静; 许耀鹏; 马丽娅; 杜阿如娜; 杨瑞香; 吴楠']::text[],
   2019, '《中国调味品》 2019年第44卷第06期 pp.150–153', 'http://www.knowcat.cn/p/20250814/2618859.html', '[s21-zhongguotiaowei-ningjing] 牛油麻辣味火锅底料的制作', 'zh',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('75d2219e-9ae1-536b-8b1b-9a07205fa8db'::uuid, 'article', 'The branding of Sichuan-Chongqing hot pot in foodscape: semiotic dissemination and translanguaging practices', ARRAY['Bill Tian-You Tang; Everard Jun-Jie Ma; Chonglong Gu']::text[],
   2026, 'Humanities and Social Sciences Communications', 'https://doi.org/10.1057/s41599-026-08822-4', '[s22-hsscom-tang-ma] The branding of Sichuan-Chongqing hot pot in foodscape', 'en',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('d7793e66-5a02-58e0-9cac-4587f6d1d229'::uuid, 'article', 'A Discussion on Chongqing Hotpot and Thumb Fight', ARRAY['Yao Wan; Thawascha Dechsubha']::text[],
   2022, 'Technium Social Sciences Journal 32:713–723', 'https://www.techniumscience.com/index.php/technium/article/view/1167', '[s23-technium-wan-dechsubha] A Discussion on Chongqing Hotpot and Thumb Fight', 'en',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('6495e913-80bb-5c61-86c4-e7aa02d443b0'::uuid, 'article', 'Globalization of Sichuan hot pot in the new era', ARRAY['James I. McDougall']::text[],
   2020, 'Asian Anthropology 20(1):77–92', 'https://doi.org/10.1080/1683478x.2020.1779970', '[s24-asian-anthro-mcdougall] Globalization of Sichuan hot pot in the new era', 'en',
   'primary', now(), 'Hermes', 'S2'::source_class, now(), 'Hermes'),
  ('6932dc94-9152-50ab-b507-949ab15b0ca9'::uuid, 'web', '“九宫格” hot pot boom: many names, confused diners', ARRAY['舜网/济南日报 (鲁网)']::text[],
   2017, '舜网/济南日报 via 鲁网 (sdnews.com.cn)', 'http://f.sdnews.com.cn/sdcj/201702/t20170224_2204609.htm', '[s39-sdnews-jiugongge] “九宫格”火锅井喷疑云：名称各异在济蔓延 食客不解', 'zh',
   'secondary', now(), 'Hermes', 'S5'::source_class, now(), 'Hermes'),
  ('25aff435-47da-5e2e-8731-ef28c3390cb1'::uuid, 'web', 'A regular''s map of Chongqing hot pot', ARRAY['界面·财经号 (小飞君)']::text[],
   2018, '界面·财经号 (jiemian.com)', 'https://m.jiemian.com/article/1884905.html', '[s41-jiemian-jiugongge] 奉上资深老饕私藏的重庆火锅地图，寒冬也要翻山越岭搓一顿', 'zh',
   'secondary', now(), 'Hermes', 'S6'::source_class, now(), 'Hermes')
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 2. THE CULTURE ITEMS  (8, the ceiling)
  -- =========================================================================
  -- The order follows the dish brief's "what leads": the shared pot first
  -- (its three stages, then the circle round it), then the dip (the diner
  -- mixes his own, then the two families of dipping sauce), then the
  -- occasion, then the shopkeepers' own accounts.
  --
  -- Every item names a place and a period, so nothing is generalised about
  -- a people.
  INSERT INTO dish_culture_items (
    id, dish_id, kind, place_label, period_label, label, scope_note,
    evidence_kind, confidence, source_id, source_locator, source_language,
    attributed_to, created_at, updated_at
  ) VALUES
    ('def05340-322b-53a5-95c9-27fd67d4f09b'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'serving', 'Chongqing city', '民国初年 to 1926',
   'The three stages: 担上, 摊上, 桌上', 's01 (the municipal gazetteer office''s non-heritage volume) gives the pot''s own three-stage career: the earliest 毛肚火锅 came from a 回民 slaughterhouse at 川道拐 outside 南纪门 and was worked out from the street snack 水八块, passing through 担上 (on the shoulder-pole), 摊上 (at the stall) and 桌上 (at the table). This is the gazetteer''s framing and dates the table stage to 1926.', 'S3', 'HIGH',
   '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 's01-difangzhi.txt, line 11 (民国初…担着挑子沿街叫卖…因这种吃法来自水上，价格又大约是一个铜板八片牛肉，因此这种简易的火锅在当时称作“水八块”。民国十五年（公元1926年），宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店，使重庆火锅的形态经由担上、摊上进而到了桌上); https://dfz.cq.gov.cn/zqlswh/rwby_417819/202412/t20241219_13907530.html', 'zh', '重庆市地方志办公室, 摘编自 重庆市文化和旅游研究院《渝味》', now(), now()),
  ('794cf3ad-cc4f-5a05-9194-e23094caf84d'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'serving', 'Chongqing, 街头 and 陋巷 (street and lane), 抗战时期', '1937-1949',
   '围炉而坐 — the circle round the pot', 's01 says what carried the pot from the wharf and the alleys onto a higher plane was not only good food and reasonable price but 用料讲究，氛围和谐 — a space and time in which 亲朋好友可以围炉而坐，在热辣的气氛中开怀畅叙，其乐融融. The pot is the heat source the friends gather round. The source describes the practice across the Republic era and does not date it more precisely.', 'S3', 'MEDIUM',
   '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 's01-difangzhi.txt, line 17 (“火锅得以从码头、陋巷登上大雅之堂的原因主要是味美实惠，用料讲究，氛围和谐，为食客提供了一个特殊的时间和空间，亲朋好友可以围炉而坐，在热辣的气氛中开怀畅叙，其乐融融”); https://dfz.cq.gov.cn/zqlswh/rwby_417819/202412/t20241219_13907530.html', 'zh', '重庆市地方志办公室, 摘编自 重庆市文化和旅游研究院《渝味》', now(), now()),
  ('986d0762-6219-5296-b3b8-2c416801a57b'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'serving', 'Chongqing city, 摊上 and 桌上 forms', '民国23年 (1934) to 抗战时期',
   'The diner mixes his own dip', 's07 records that when the pot moved from the shoulder-pole to the table, the clay stove stayed but the divided iron basin was replaced by a small copper pot, and 卤汁、蘸汁，也改由食客自行配合 — the broth and the dipping sauce alike were now mixed by the diner himself, to suit Chongqing people''s own taste. The source attributes the change to the 抗战 period. The same passage is also carried in s03 line 17 inside its quotation of 李劼人''s essay (''卤汁、蘸汁，也改由食客自行配合，以求干净而适合各人的口味''), and s02 line 29 quotes the same wording as ''卤汁蘸料，也改为由食客自行配料''. The museum text and the 李劼人 quotation therefore overlap and are not independent of one another on this point.', 'S3', 'MEDIUM',
   '3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, 's07-3gmuseum-huoguo.txt, line 25 (抗战时期，国府西迁，火锅迎来了第一个黄金时段…泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合); https://www.3gmuseum.cn/web/article/1430008527383924736/web/content_1430008527383924736.html', 'zh', '重庆中国三峡博物馆', now(), now()),
  ('6fcc81ee-9e07-510a-ae75-7f356a424ada'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'serving', 'Chongqing city', '2015 (source publication)',
   'The 味碟 family — dipping sauces mixed by the diner', 's03 records that the condiments that go with Chongqing hot pot are numerous and can be made with 麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清, and that the cooked food is dipped in them, 既调和滋味，又降火生津 — both harmonising the flavour and reducing internal heat and generating saliva. The source also gives the count 数量可达30多种. The dish is not a fixed recipe: the components are listed and the mixing is left to the diner.', 'S3', 'MEDIUM',
   '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 's03-ccas-renminwang.txt, line 29 (“附属重庆火锅的味碟也很多，可用麻油、蚝油、熟菜油、汤汁和味精、蒜泥、蛋清等调制而成，将烫好的菜品蘸着吃，既调和滋味，又降火生津”); https://m.ccas.com.cn/site/content/102759.html', 'zh', '中国烹饪协会 page, text credited to 人民网', now(), now()),
  ('4713cf77-cdb4-57e9-b6b1-7312a19cdeda'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'serving', 'Sichuan and Chongqing (source gives no narrower scope)', 'undated on the source page',
   'The 油碟 — a bowl of sesame oil, garlic and coriander, mixed to taste', 's16 states that the dipping sauce is called 油碟 in Sichuan, that sesame oil is the base and the diner adds seasonings of their own liking to make a bowl unique to them, and gives the ingredient list as 芝麻油（底料）, 耗油, 黑醋, 香菜, 蒜, 盐. LIMITATION: s16 is an unattributed personal website that the pilot''s own source sheet records as cited by the Chinese Wikipedia article and as supporting no independent specific claim; it carries no date, no author and no publisher, so it cannot support a present-tense claim on its own. Carried at LOW confidence on that basis. The pilot''s gap note records that the dipping dish rests on this source and must not be given a specific flag.', 'S6', 'LOW',
   '0dcea1eb-794e-584d-a07c-e5992d917fbb'::uuid, 's16-meiweisichuan.txt, lines 13, 15, 17 and 23-25 (选好锅底以后就是选择什么样的油碟…在四川把沾酱称做「油碟」…芝麻油做为底料，再在其中将以下调料按个人喜好放入，做成一碗属于自己独一无二的油碟… ・芝麻油（底料） ・耗油 ※1大勺 ・黑醋 ※1小勺 ・香菜 ※许多！！ ・蒜 ※少许 ・盐 ※少许); https://meiweisichuan.me/cn/gourmet/huoguo/hg_about_cn.html', 'zh', NULL, now(), now()),
  ('9ade8226-5db0-5fe3-84c4-6378ec89e52f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'occasion', 'Chongqing city', '抗战时期 (1937-1945)',
   'The first golden age, and the long street of hot-pot shops', 's07 says that when the national government moved west the pot had 第一个黄金时段, the clay stove stayed but the divided iron basin became a small copper pot and the broth and dip were left to the diner; the dish range widened from plain offal to raw fish, live crucian carp, duck offal, eel and blood curd, and 云龙火锅、一四一、夜光杯 became famous old names, with visiting officials and literati coming to taste them. The source quotes a couplet for the scene: 日暮长街吃火锅，家家扶得醉人归.', 'S3', 'HIGH',
   '3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, 's07-3gmuseum-huoguo.txt, line 25 (抗战时期，国府西迁，火锅迎来了第一个黄金时段…“云龙火锅”、“一四一”、“夜光杯”等老字号十分著名…“日暮长街吃火锅，家家扶得醉人归”); https://www.3gmuseum.cn/web/article/1430008527383924736/web/content_1430008527383924736.html', 'zh', '重庆中国三峡博物馆', now(), now()),
  ('66005db3-e395-5611-a4f6-c5ff3434d90f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'community_account', 'Chongqing, 宰房街 (later 南纪门城内一带; now under the Yangtze River Bridge)', '民国十五年 (1926)',
   'The Ma brothers take the pot into a shop', 's01''s gazetteer account: 民国十五年（公元1926年），宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店，使重庆火锅的形态经由担上、摊上进而到了桌上，食客也遍及普通市民 — in 1926 the Ma brothers of 宰房街 formally took hot pot into a restaurant, so that the form moved from shoulder-pole to stall to table, and the customers came to include ordinary townspeople. This is the gazetteer''s dated account of the founding of the shop form, and the pilot record notes that it is not independent of the same story told in s03 and s07.', 'S3', 'HIGH',
   '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 's01-difangzhi.txt, line 11 (“民国十五年（公元1926年），宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店，使重庆火锅的形态经由担上、摊上进而到了桌上”); https://dfz.cq.gov.cn/zqlswh/rwby_417819/202412/t20241219_13907530.html', 'zh', '重庆市地方志办公室, 摘编自 重庆市文化和旅游研究院《渝味》', now(), now()),
  ('21db5b6c-b958-5fda-a8b2-7e34c57566ab'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'community_account', 'Chongqing, 下宰房街, 南纪门 (now under the Yangtze River Bridge)', '民国十五年 (c. 1926)',
   'Two Hui brothers buying up unsold tripe', 's07 tells the founding story from the shopkeepers'' side: 有两个姓马的回民兄弟，突发奇想，廉价收购不易售出的牛毛肚和血旺，在下宰房街开了一家小餐馆 — two Hui brothers surnamed Ma, on a whim, bought up cheaply the tripe and blood curd that could not be sold and opened a small restaurant on Zai Fang Street. Cattle were driven over from the south bank each morning over the 川黔大路 and slaughtered there, which is why the offal was cheap. The museum''s text gives no name beyond the surname.', 'S3', 'HIGH',
   '3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, 's07-3gmuseum-huoguo.txt, line 25 (火锅店: “有两个姓马的回民兄弟，突发奇想，廉价收购不易售出的牛毛肚和血旺，在下宰房街开了一家小餐馆”); https://www.3gmuseum.cn/web/article/1430008527383924736/web/content_1430008527383924736.html', 'zh', '重庆中国三峡博物馆', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- -------------------------------------------------------------------------
  -- 2b. The English renderings of the culture items
  -- -------------------------------------------------------------------------
  -- The base row holds the source's own language; the translation holds the
  -- English. UNIQUE (culture_item_id, locale) makes this re-runnable.
  INSERT INTO dish_culture_item_translations (
    id, culture_item_id, locale, label, scope_note, created_at, updated_at
  ) VALUES
    ('625b75f3-443c-5a0e-9cd7-783afa81968c'::uuid, 'def05340-322b-53a5-95c9-27fd67d4f09b'::uuid, 'en', 'The three stages: 担上, 摊上, 桌上', 'A gazetteer account of the three stages; it does not establish the dish''s start date beyond the table stage, nor a fixed recipe.', now(), now()),
  ('b2a06292-c733-50ac-b6f5-217f32976807'::uuid, '794cf3ad-cc4f-5a05-9194-e23094caf84d'::uuid, 'en', '围炉而坐 — the circle round the pot', 'Describes the Republic-era practice of sitting round the pot; it does not date the practice more precisely, nor say who paid for the meal.', now(), now()),
  ('b12d9fdd-23a1-50c2-9880-9a2ad1d0fd5f'::uuid, '986d0762-6219-5296-b3b8-2c416801a57b'::uuid, 'en', 'The diner mixes his own dip', 'Attributes the diner''s own mixing to the war years; it does not establish when the divided basin was abandoned. Museum text and s03 overlap.', now(), now()),
  ('416aac8d-1d8a-52e9-a28a-bb3fa728bce1'::uuid, '6fcc81ee-9e07-510a-ae75-7f356a424ada'::uuid, 'en', 'The 味碟 family — dipping sauces mixed by the diner', 'Lists condiments and says they are mixed by the diner; it does not establish a fixed recipe, nor the count as a standard.', now(), now()),
  ('5407b6fe-f770-5632-b5d2-6324a72fb815'::uuid, '4713cf77-cdb4-57e9-b6b1-7312a19cdeda'::uuid, 'en', 'The 油碟 — a bowl of sesame oil, garlic and coriander, mixed to taste', 'An unattributed personal site with no date, author or publisher; it cannot support a present-tense claim, and is carried at LOW confidence.', now(), now()),
  ('4b1c2e7d-8f94-528e-aa5c-6b3f40ab9be0'::uuid, '9ade8226-5db0-5fe3-84c4-6378ec89e52f'::uuid, 'en', 'The first golden age, and the long street of hot-pot shops', 'A museum account of the wartime golden age; it does not establish which shops were open, nor the dish''s popularity in numbers.', now(), now()),
  ('1d298b5a-3f18-585a-9bf3-29b6fa5c50c0'::uuid, '66005db3-e395-5611-a4f6-c5ff3434d90f'::uuid, 'en', 'The Ma brothers take the pot into a shop', 'The gazetteer''s dated account of the founding; it is not independent of the same story told in s03 and s07.', now(), now()),
  ('060057b3-0672-5102-8378-6f83ced9a96c'::uuid, '21db5b6c-b958-5fda-a8b2-7e34c57566ab'::uuid, 'en', 'Two Hui brothers buying up unsold tripe', 'The museum''s exhibition text; it gives no name beyond the surname, and no date for the shop''s opening.', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 3. THE VENUES  (5, the ceiling)
  -- =========================================================================
  --  credited_with   the Ma brothers' shop (1926), and the hot pot museum
  --  early_recorded  the first restaurant record (1934); the Ma widow's
  --                  tripe shop on Jiaochangkou
  --  long_standing   a current old hot pot shop, with its years
  --
  -- The streets, squares, docks and roads -- 宰房街, 较场坝, 八一路, 朝天门
  -- and the river junction -- are NOT venues. They are places and history,
  -- and they live in the record's places and history chapters.
  --
  -- Every status is 'status not checked' and every status_checked_at is
  -- NULL, because no source in the pilot set is a current primary source
  -- for any venue's trading status.
  INSERT INTO dish_venues (
    id, dish_id, name, name_gloss, place_label, role, years_label,
    source_id, source_locator, status, status_source_id, status_checked_at,
    created_at, updated_at
  ) VALUES
    ('0604fb52-f293-54f2-a352-aa70d2f89583'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '马记老正兴（马氏兄弟火锅店）', 'Ma Ji Lao Zhengxing — the Ma brothers'' hot pot shop', 'Chongqing, 宰房街 / 下宰房街, 南纪门 (now under the Yangtze River Bridge)',
   'credited_with', '1926 (民国十五年)', '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 's01-difangzhi, para. 2, the sentence beginning 民国十五年（公元1926年）, 宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店; s03-ccas-renminwang, para. 2, the sentence beginning 至于纯粹地道的毛肚火锅，据老重庆们回忆，出现于民国十五年前后，发源地不是江北而是下半城南纪门的宰房街（现长江大桥桥坎下）; s04-chinanews-nieganru, the interview section headed 重庆火锅最早起源于哪里？码头边的“水八块”, the sentences beginning 据他介绍，当时重庆南纪门川道拐回民马氏开了一家宰坊街 and 在当时，住在南纪门附近的马氏兄弟某日看见并品尝后，将其引入店堂，取店名为“马记老正兴”; s07-3gmuseum-huoguo, 第二单元 山城漫步, the 火锅店 panel, the sentence beginning 真正的重庆毛肚火锅出现于民国十五年(1926年)前后。有两个姓马的回民兄弟',
   'status not checked', NULL, NULL, now(), now()),
  ('40c35506-68b0-5587-a4bf-2873fc82f2e8'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '重庆城内一家小饭馆（1934）', 'A small Chongqing restaurant, 1934', 'Chongqing city (城内)',
   'early_recorded', '1934 (民国23年)', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the 1947 《四川时报》 quotation of 李劼人《毛肚火锅也滥觞于劳苦大众》（谈中国人的食之二）, the sentence 直到民国23年，重庆城内一家小饭馆才将它高尚化了，从担头移到桌上; and the 1948 《风土什志》 wording 直到民国23年，重庆城内才有一家小饭店将它高尚化了，从担头移到桌上',
   'status not checked', NULL, NULL, now(), now()),
  ('d7b627fa-677c-5721-84cb-334e39cc72a3'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '较场口街边马姓老妪的毛肚火锅', 'The tripe hot pot of the old woman surnamed Ma on Jiaochangkou street', 'Chongqing, 较场口 (Jiaochangkou)',
   'early_recorded', '抗战时期 (1937-1945)', '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'para. 2, the closing sentence beginning 直到抗战时期，较场口街边仍有一马姓老妪开一家专供应毛肚的正宗毛肚火锅',
   'status not checked', NULL, NULL, now(), now()),
  ('e1d1ff2b-6cd2-501a-94c9-73b13b93bb54'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '地下之城老火锅', 'The ''Underground City'' old hot pot', 'Chongqing, 两江新区 (Liangjiang New Area)',
   'long_standing', '2026 (in the current report)', '7468f731-e080-508b-8a39-b2b65379a040'::uuid, 'the paragraph beginning 室外热浪滚滚，位于重庆两江新区的“地下之城老火锅”却自有一方清凉天地, with the caption 8月10日，在重庆市两江新区，外国游客在“地下之城老火锅”品尝火锅',
   'status not checked', NULL, NULL, now(), now()),
  ('ed1972ee-c4ea-5e79-a78f-0cfdb9f6f888'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, '重庆市九龙坡区火锅博物馆', 'The Chongqing hot pot museum, Jiulongpo', 'Chongqing, 九龙坡区 (Jiulongpo District)',
   'credited_with', 'first reported in a 2015 visit (the source date); no opening date is given', 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'the opening paragraph, the sentence beginning 然而，在你享受饕餮美食的时候，关于火锅你又了解多少呢？记者日前走访了位于重庆市九龙坡区的火锅博物馆',
   'status not checked', NULL, NULL, now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- -------------------------------------------------------------------------
  -- 3b. The English renderings of the venues
  -- -------------------------------------------------------------------------
  -- name holds the English name; name_gloss holds the note that says what the
  -- sources do and do not establish, and that the Ma shop's four
  -- attestations are not independent of one another.
  INSERT INTO dish_venue_translations (
    id, venue_id, locale, name, name_gloss, created_at, updated_at
  ) VALUES
    ('f4a7991d-67de-51fd-8d75-58cd86ae0b8e'::uuid, '0604fb52-f293-54f2-a352-aa70d2f89583'::uuid, 'en', 'Ma Ji Lao Zhengxing — the Ma brothers'' hot pot shop', 'One venue, four attesting sources. s01 dates the formal move into a restaurant to 民国十五年（公元1926年）at 宰房街（今南纪门城内一带）; s03 places the founding at 民国十五年前后 on 宰房街 and says the origin was 下半城 rather than 江北; s04 carries both the Hui Ma family''s 宰坊街 and the shop''s own name 马记老正兴, taken when the brothers brought the street cooking into the shop, and reports that the museum now holds the shop''s tin pot (重8斤3两); s07 tells the same story from the shopkeepers'' side, with two Hui brothers surnamed Ma on 下宰房街 buying up cheap unsold tripe and blood curd. The four accounts are NOT independent of one another: s01 and s03 descend from the same gazetteer tradition and s07''s museum text carries the same wording, so this is one venue with one contested founding, not four separate shops. Its trading status was not checked against a current source, so no ''open as of'' date is claimed.', now(), now()),
  ('b6181bb5-0146-5107-9c3d-79df4cb98b94'::uuid, '40c35506-68b0-5587-a4bf-2873fc82f2e8'::uuid, 'en', 'A small Chongqing restaurant, 1934', 'The earliest record found of hot pot being served at a restaurant table, ''in the collections searched'': s02 quotes the 1947 《四川时报》 (until 民国23年，重庆城内一家小饭馆才将它高尚化了，从担头移到桌上) and, in a second and independent 1948 《风土什志》 version, the same fact with the wording 重庆城内才有一家小饭店. The shop is not named, so the venue is identified by its year and kind. Status not checked: no current source was consulted, so no ''open as of'' date is claimed. The shop has long since gone; that is a fact about the period, not a status to record.', now(), now()),
  ('0eb2bda0-8a45-5a78-a464-31cbe5fb5bf0'::uuid, 'd7b627fa-677c-5721-84cb-334e39cc72a3'::uuid, 'en', 'The tripe hot pot of the old woman surnamed Ma on Jiaochangkou street', 's03 closes the founding passage with 较场口街边仍有一马姓老妪开一家专供应毛肚的正宗毛肚火锅 — an old woman surnamed Ma -- 姓老妪 gives the surname, and the source does not say she was a widow -- still running a shop on Jiaochangkou street that served only tripe, the genuine article. It is the latest of the Republic-era street shops the source names, and the record of a named proprietor rather than of a street of stalls. Status not checked.', now(), now()),
  ('aefdc04c-6222-5464-8953-32c58759d63b'::uuid, 'e1d1ff2b-6cd2-501a-94c9-73b13b93bb54'::uuid, 'en', 'The ''Underground City'' old hot pot', 's05 (新华社, 2026) reports on the old Chongqing hot pot shops that run on the 牛油锅底 and the 分格锅 tradition, and names 地下之城老火锅 among them, with a caption showing visitors eating there on 8月10日. The source is press from 2026, but it is a REPORT about the scene rather than a statement of this venue''s own trading status, so no ''open as of'' date is claimed. Status not checked.', now(), now()),
  ('9e71c052-87fa-522e-bd01-d2baa7e211cd'::uuid, 'ed1972ee-c4ea-5e79-a78f-0cfdb9f6f888'::uuid, 'en', 'The Chongqing hot pot museum, Jiulongpo', 'The 火锅博物馆 is the institution that holds the pot''s material history — the divided basin, the shoulder-pole, the 毛肚 and the old shop signs — and s04 walks the reporter through it while explaining the dish''s origin, which is why it is listed: the sources tie the museum to the dish''s history as its principal custodian. It is a museum, not a restaurant. Status not checked: the pilot did not verify the museum''s current opening status from a current primary source, and the 2015 date in the source is the interview date, not a status check.', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 4. THE NAME FORMS  (8, the ceiling)
  -- =========================================================================
  -- Distinct attested forms, not spellings. The selection keeps one
  -- attestation per form, the one that carries the best date:
  --   毛肚火锅   the name the dish did NOT have before the 1920s
  --   水八块     the street name (1942)
  --   毛肚子     the 1938 article title
  --   九宫格     the pot form
  --   红汤火锅   the 1926-era name
  --   连锅闹     the wharf form
  --   Chongqing hotpot / Sichuan-Chongqing hot pot   the English names
  --
  -- date_precision is 'year' where the source dates the attestation and
  -- 'unknown' where it does not; nothing is dated more precisely than the
  -- source dates it.
  INSERT INTO dish_journey_name_forms (
    id, dish_id, beat_id, name, language, script, date_label,
    date_precision, source_id, locator, note, created_at, updated_at
  ) VALUES
    ('a8f17144-de76-5835-8727-fc568115d353'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '毛肚火锅', 'zh', 'Hans',
   '现名；民国10年前（1920年代）尚未有此名', 'unknown', '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 'the title 重庆非遗 and para. 4, the sentence beginning 早期火锅菜品主要是牛毛肚、猪黄喉、鸭肠、牛血旺等; the name itself is the subject of the 重庆市文化和旅游发展委员会 entry, s08-cq-whlyw, which reads 重庆火锅，又称麻辣火锅或毛肚火锅', 'Carried forward with the pilot''s own attribution (pilot: source_ids s01-difangzhi, s03-ccas-renminwang). The name is not the oldest form of the dish: s02-cqcb-linwenyu quotes the pre-war article that says 民国10年前是没有“毛肚火锅”这个名字的，只有较场坝……空地的露天摊子上有卖“水八块”的. Its basis is the obligatory item — the pot was named for the tripe it could not do without, and 重庆 became the name for the whole pot (s03-ccas-renminwang, para. 2: 这据说，这就是重庆毛肚火锅的起源和得名).', now(), now()),
  ('a21b97ba-7658-5118-b180-a87ceeb25105'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '水八块', 'zh', 'Hans',
   '1942年夏（the article 《水八块》）', 'year', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the quotation of the 1942 summer article 《水八块》: 在街头巷尾，小火炉上放着一个铁锅子，分做八格，里面熬着一些卤汁，很有些像毛肚火锅。周围坐着三五个人，各人占有一格地方，将碟子里的一块块生牛肉片、猪杂碎，放在里面烫着吃，俗称为水八块', 'The earliest dated attestation of the name as a printed article title. The same passage is the record that the pot had eight sections at first — 铁锅中放置的是八个格子，即重庆火锅的格子最早是八格 — and that the later grid was adopted because it was easier to make and to seat more guests: 井字格（现九宫格）.', now(), now()),
  ('f8ac6575-d572-55da-93ec-68ff358504d4'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '毛肚子', 'zh', 'Hans',
   '1938年夏（the article 《毛肚子》）', 'year', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the quotation of the 1938 summer article 《毛肚子——重庆食品介绍之七》, the sentence 老实说，“毛肚子”在本地成为一种特殊的食品，至今还不过十年的历史', 'The 下江人 name for the dish, as the 1938 article puts it: 毛肚子是下江人的说法，即毛肚火锅. The article dates the local form of the food at not much more than ten years, i.e. the late 1920s, and describes the blanching of the tripe and the dip.', now(), now()),
  ('8ac5968e-6f3b-58a0-be7b-9b63dead963f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '九宫格', 'zh', 'Hans',
   '后期（later than the eight-section pot; the source gives no date）', 'unknown', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the sentence beginning 后期发展过程中，人们发现锅中放置的井字格（现九宫格）更容易制作、能容纳更多的客人，烫煮也更为合理，于是大加采用，大行其道', 'The name of the pot''s later grid, given in the source as the present form of the earlier 井字格: the eight sections were replaced because the new grid was easier to make and to seat more guests. The row records the name and its stated relative date — the source says only that it came later than the eight-grid pot, not when.', now(), now()),
  ('5dd16c94-b523-5f84-960c-6b9077f079fd'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '红汤火锅', 'zh', 'Hans',
   '民国十五年前后（约1926年）', 'unknown', '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'para. 2, the sentence beginning 有马氏兄弟廉价收购不易售出的牛毛肚和血旺，在下宰房街开了一家以毛肚为主要菜品仿市井“水八块”的制作和吃法的红汤毛肚火锅馆', 'The kind of pot the Ma brothers'' shop was said to run: a 红汤毛肚火锅馆. The colour term 红汤 is the source''s own, not the modern split into 红汤锅 and 清汤锅 that s01-difangzhi lists. The pilot''s dispute about the 1926 date is carried in depth-stories.json.', now(), now()),
  ('939546a3-2a79-5b76-b0dc-7c2dbfbe2ac5'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, '连锅闹', 'zh', 'Hans',
   '清末民初至民国（wharf form）', 'unknown', '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 's01-difangzhi.txt, line 9, the sentence beginning 这种"连锅闹"的饮食既可祛寒除湿', 'The name the wharf version of the pot went by, as the gazetteer records it: 这种"连锅闹"的饮食既可祛寒除湿，也能满足生活在社会底层的船工和纤夫... The pot was an iron pot of beef tallow and stock carried by boatmen and porters on the riverbank, and 连锅闹 is the name the source gives that form.', now(), now()),
  ('aa7c6855-7309-5247-85ad-61af462c7d1e'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, 'Chongqing hotpot', 'en', 'Latin',
   '2022（the study''s publication）', 'year', 'd7793e66-5a02-58e0-9cac-4587f6d1d229'::uuid, 'the article title A Discussion on Chongqing Hotpot and Thumb Fight, and the running text throughout, e.g. the sentence Another theory is that the Chongqing hotpot originated from a cattle slaughterhouse in the city center', 'The English form the 2022 Technium study uses throughout, with the compound written as one word (hotpot) rather than two. The pilot record filed ''Chongqing hot pot'' as an exonym with sources s18/s22/s23; this capture attests the one-word spelling, so the two-word spelling of the pilot''s name row is not separately attested by it. s18-nongyekaogu-wangmeng carries no Chongqing hot pot string at all — the exact-string count for ''chongqing'' in that capture is 0.', now(), now()),
  ('2ed9ef22-ba93-5e4b-906e-db99f223cf22'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, NULL, 'Sichuan-Chongqing hot pot', 'en', 'Latin',
   '2026（the study''s acceptance year）', 'year', '75d2219e-9ae1-536b-8b1b-9a07205fa8db'::uuid, 'the article title The branding of Sichuan-Chongqing hot pot in foodscape: semiotic dissemination and translanguaging practices, and the abstract, the sentence As a category of spicy hot pot, Sichuan-Chongqing hot pot (SCH) is becoming increasingly popular in China and around the world', 'The form the 2026 branding study uses, and the one the pilot''s ''Chongqing hot pot'' exonym row was resting on in part. This capture contains no ''mala hot pot'' and no bare ''Chongqing hot pot'' (exact-string counts are 0 for ''mala'' and for the two-word phrase); it writes the two-word form only inside the compound ''Sichuan-Chongqing hot pot''. The study also uses the abbreviation SCH and calls the category a spicy hot pot based on beef tallow or canola oil with chilies, peppercorns and onions.', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 5. THE STORIES  (6, the ceiling)
  -- =========================================================================
  -- The competing accounts, and no winner. All six are 'disputed', because
  -- on each of them the credible sources conflict:
  --   the birthplace: 江北 against the 宰房街 slaughterhouse street
  --   the wharf origin, and the claim that the dish began there
  --   the year the dish reached a shop: 1926 against 1934
  --
  -- The claim text names the competing account in the same row where it is
  -- the point of the dispute, so a reader sees the conflict and not only one
  -- side of it.
  INSERT INTO dish_journey_stories (
    id, dish_id, claim, attributed_to, attribution_kind, status,
    source_id, locator, beat_id, created_at, updated_at
  ) VALUES
    ('24d906de-6405-592f-9adb-dbc14d996e2f'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The dish''s true home is 重庆江北, on the far bank from the walled city, where the water-buffalo offal that the pot was built on was sold.', '李劼人 (pen name 夌乐), 《毛肚火锅也滥觞于劳苦大众》, 1947, and 《漫谈中国人之衣食住行》, 1948', 'published',
   'disputed', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the 1948 《风土什志》 quotation, the sentence beginning 而吃水牛之毛肚火锅，则发源于重庆对岸之江北; with the 1947 《四川时报》 wording 不过与重庆一江之隔的江北，则出卖水牛肉的极多', NULL, now(), now()),
  ('26433520-b983-5481-bb5f-63120bfa29b6'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The dish''s birthplace is the slaughterhouse street in the city centre: in the late Qing the area at 川道拐 (later 南纪门) had a slaughterhouse supplying beef for the Hui, by 1936 there were 16 cattle and 3 sheep slaughterhouses, and discerning stall owners set up the first simple hot-pot restaurants there for coolies and the poor.', 'Yao Wan and Thawascha Dechsubha, A Discussion on Chongqing Hotpot and Thumb Fight, Technium Social Sciences Journal 32 (2022), citing Deng, X. (2009), ''Chongqing hotpot and the municipality''s urban culture'', 重庆社会科学, 06, 94-98, as cited by Yao Wan and Thawascha Dechsubha', 'published',
   'disputed', 'd7793e66-5a02-58e0-9cac-4587f6d1d229'::uuid, 'the paragraph Another theory is that the Chongqing hotpot originated from a cattle slaughterhouse in the city center (the capture breaks this sentence across lines)', NULL, now(), now()),
  ('4491f564-80e4-5c1a-9955-98a8fb7a23dc'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The dish''s origin is the wharf workers'' pot, and the dish reached its shop form in 1926 at the 宰房街 slaughterhouse street where the Ma brothers turned discarded tripe and blood curd into a red-broth pot; the account of the wharf origin and of the 1926 shop are told together as the dish''s beginning.', '聂赣如, founder and curator of the 九龙坡区火锅博物馆, interviewed by 新华网 (陈舒, 刘恩黎)', 'oral',
   'disputed', 'c646da5b-e96c-5170-a768-a9d9d1c96cb1'::uuid, 'the interview section headed 重庆火锅最早起源于哪里？码头边的“水八块”, the quoted line “水八块”由拉船的纤夫捡起后洗净，投到用鹅卵石架起的铜锅里混煮; and the sentence 在当时，住在南纪门附近的马氏兄弟某日看见并品尝后，将其引入店堂，取店名为“马记老正兴”', NULL, now(), now()),
  ('0587fda1-c2f9-5fa7-b383-989a2cfad8db'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The dish began with the wharf labour of the late Qing and early Republic: boatmen and porters on the Chongqing riverbank gathered around a stove with an iron pot of marinade and boiling mixed vegetables, which is the original form of the pot.', '郭同耀《重庆民俗概观》, as reported by Yao Wan and Thawascha Dechsubha in the 2022 Technium study', 'secondary',
   'disputed', 'd7793e66-5a02-58e0-9cac-4587f6d1d229'::uuid, 'the passage In his book, An Overview of Chongqing Folk Customs(重庆民俗概观), Guo Tongyao(郭同耀) pointed out that the dockworkers on the Chongqing Riverside, in the late Qing Dynasty and the early Republic of China, gathered around a stove (the capture breaks this across lines)', NULL, now(), now()),
  ('0a025c28-5525-5dc1-a200-3cd57b2b146d'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The dish''s first restaurant came in 民国十五年（公元1926年）, when the Ma brothers of 宰房街 (今南纪门城内一带) formally took the pot into a restaurant, so that the form of the dish moved 经由担上、摊上进而到了桌上.', '重庆市文化和旅游发展委员会, 《地方志》 entry 【重庆非遗】重庆火锅, 2024-12-19', 'published',
   'disputed', '1c8032bc-a727-50d1-b00e-ecabfd53b7a7'::uuid, 'para. 2, the sentence beginning 民国十五年（公元1926年），宰房街（今南纪门城内一带）的马氏兄弟正式把火锅经营进饭店', NULL, now(), now()),
  ('d7fa6a25-bb03-5505-a29d-936456a9d088'::uuid, 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'::uuid, 'The restaurant move came in 民国23年（1934年）, not 1926: the shoulder-pole stall became a small restaurant in the walled city, the 担头 moving to the 桌上, the divided tin basin replaced by a copper pot, and the 卤汁 moved to the table.', '李劼人 (pen name 夌乐), in 《毛肚火锅也滥觞于劳苦大众》, 《四川时报》副刊, 1947, repeated in 《漫谈中国人之衣食住行》, 《风土什志》, September 1948', 'published',
   'disputed', '9b9268a1-37cd-5954-9b8e-c90e373fee81'::uuid, 'the 1947 《四川时报》 quotation of 李劼人《毛肚火锅也滥觞于劳苦大众》（谈中国人的食之二）, the sentence 直到民国23年，重庆城内一家小饭馆才将它高尚化了，从担头移到桌上; and the 1948 《风土什志》 wording 直到民国23年，重庆城内才有一家小饭店将它高尚化了，从担头移到桌上', NULL, now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- 6. THE PROOFS
  -- =========================================================================
  -- Every assertion below RAISEs on failure, so the migration cannot commit
  -- with a wrong result. A migration that silently did nothing would also
  -- exit 0 -- and scripts/check-ci-markers.sh treats a gate that did not
  -- report as a gate that did not run. So the count of assertions that were
  -- reached and passed is reported here, and the CI step greps for it.

  -- P1. Every depth row carries a source that exists.
  --     (zero rows = every source_id resolves)
    SELECT count(*) INTO v_bad
      FROM dish_culture_items c
     WHERE c.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND NOT EXISTS (SELECT 1 FROM sources s WHERE s.id = c.source_id);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P1 FAILED: % culture item(s) cite a source that does not exist', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND NOT EXISTS (SELECT 1 FROM sources s WHERE s.id = v.source_id);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P1 FAILED: % venue(s) cite a source that does not exist', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_journey_name_forms n
     WHERE n.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND NOT EXISTS (SELECT 1 FROM sources s WHERE s.id = n.source_id);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P1 FAILED: % name form(s) cite a source that does not exist', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_journey_stories t
     WHERE t.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND NOT EXISTS (SELECT 1 FROM sources s WHERE s.id = t.source_id);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P1 FAILED: % story(s) cite a source that does not exist', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P2. No depth row is unsourced, and no locator is empty.
    SELECT count(*) INTO v_bad
      FROM dish_culture_items c
     WHERE c.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (c.source_id IS NULL OR c.source_locator IS NULL OR btrim(c.source_locator) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % culture item(s) are unsourced or unlocated', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (v.source_id IS NULL OR v.source_locator IS NULL OR btrim(v.source_locator) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % venue(s) are unsourced or unlocated', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_journey_name_forms n
     WHERE n.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (n.source_id IS NULL OR n.locator IS NULL OR btrim(n.locator) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % name form(s) are unsourced or unlocated', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_journey_stories t
     WHERE t.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (t.source_id IS NULL OR t.locator IS NULL OR btrim(t.locator) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P2 FAILED: % story(s) are unsourced or unlocated', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P3. The counts are the curated counts. The ceiling is a ceiling, so the
  --     count may be lower, never higher.
    SELECT count(*) INTO v_count FROM dish_culture_items
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count > 8 THEN RAISE EXCEPTION 'P3 FAILED: % culture items, the ceiling is 8', v_count; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_count FROM dish_venues
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count > 5 THEN RAISE EXCEPTION 'P3 FAILED: % venues, the ceiling is 5', v_count; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_count FROM dish_journey_name_forms
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count > 8 THEN RAISE EXCEPTION 'P3 FAILED: % name forms, the ceiling is 8', v_count; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_count FROM dish_journey_stories
     WHERE dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
    IF v_count > 6 THEN RAISE EXCEPTION 'P3 FAILED: % stories, the ceiling is 6', v_count; END IF;
    v_passed := v_passed + 1;

  -- P4. No venue claims 'open as of <date>' without a status source and a
  --     check date.
    SELECT count(*) INTO v_bad
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND v.status LIKE 'open as of%'
       AND (v.status_source_id IS NULL OR v.status_checked_at IS NULL);
    IF v_bad > 0 THEN RAISE EXCEPTION 'P4 FAILED: % venue(s) claim an open-as-of date on no evidence', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P5. Every culture item names a place and a period.
    SELECT count(*) INTO v_bad
      FROM dish_culture_items c
     WHERE c.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (c.place_label IS NULL OR btrim(c.place_label) = ''
            OR c.period_label IS NULL OR btrim(c.period_label) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P5 FAILED: % culture item(s) name no place or no period', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P6. Every culture item's kind is one the table allows, and every story's
  --     status is one the table allows.
    SELECT count(*) INTO v_bad
      FROM dish_culture_items c
     WHERE c.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND c.kind NOT IN ('occasion','serving','eating','making','meaning','naming','community_account');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P6 FAILED: % culture item(s) carry an unknown kind', v_bad; END IF;
    v_passed := v_passed + 1;

    SELECT count(*) INTO v_bad
      FROM dish_journey_stories t
     WHERE t.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND t.status NOT IN ('told','disputed');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P6 FAILED: % story(s) carry an unknown status', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P7. Every venue carries its years.
    SELECT count(*) INTO v_bad
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND (v.years_label IS NULL OR btrim(v.years_label) = '');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P7 FAILED: % venue(s) carry no years', v_bad; END IF;
    v_passed := v_passed + 1;

  -- P8. The source set is the pilot's 21 and no more.
  --     The 21 KEYS are listed explicitly, not matched by a shape. Other
  --     research in the repository uses the same '[sNN-' key shape, so a
  --     shape match would count -- and then judge -- rows that are not
  --     this pilot's.
    SELECT count(*) INTO v_count
      FROM sources
     WHERE position(']' in citation_text) > 0
       AND substring(citation_text from 2 for position(']' in citation_text) - 2) = ANY (ARRAY[
       's01-difangzhi','s02-cqcb-linwenyu','s03-ccas-renminwang',
       's04-chinanews-nieganru','s05-xinhua-2026','s07-3gmuseum-huoguo',
       's08-cq-whlyw','s09-cng-lanyong','s10-cass-zhangjian',
       's11-nongyekaogu-yushuai','s12-gmw-yaoweijun','s16-meiweisichuan',
       's18-nongyekaogu-wangmeng','s19-minzuxuekan-xiaokunbing',
       's20-nanningzhiye-liaoxinyue','s21-zhongguotiaowei-ningjing',
       's22-hsscom-tang-ma','s23-technium-wan-dechsubha',
       's24-asian-anthro-mcdougall','s39-sdnews-jiugongge',
       's41-jiemian-jiugongge']);
    IF v_count <> 21 THEN RAISE EXCEPTION 'P8 FAILED: % pilot sources, expected exactly 21', v_count; END IF;
    v_passed := v_passed + 1;

  -- P9. The Ma brothers' shop is ONE venue, not four, and it cites all four
  --     of its attesting sources.
    SELECT count(*) INTO v_count
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND v.name LIKE '%马记老正兴%';
    IF v_count <> 1 THEN RAISE EXCEPTION 'P9 FAILED: the Ma shop is % venue rows, it must be one', v_count; END IF;

    SELECT count(*) INTO v_count
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND v.name LIKE '%马记老正兴%'
       AND v.source_locator LIKE '%s01-difangzhi%'
       AND v.source_locator LIKE '%s03-ccas-renminwang%'
       AND v.source_locator LIKE '%s04-chinanews-nieganru%'
       AND v.source_locator LIKE '%s07-3gmuseum-huoguo%';
    IF v_count <> 1 THEN RAISE EXCEPTION 'P9 FAILED: the Ma shop does not cite all four of its sources (found %)', v_count; END IF;
    v_passed := v_passed + 1;

  -- P10. The source set is reproducible: the ids are the derived ones.
  --      Restricted to the pilot's own 21 KEYS, for the same reason as P8:
  --      another dish's sources are not this pilot's business.
    SELECT count(*) INTO v_count
      FROM sources
     WHERE position(']' in citation_text) > 0
       AND substring(citation_text from 2 for position(']' in citation_text) - 2) = ANY (ARRAY[
       's01-difangzhi','s02-cqcb-linwenyu','s03-ccas-renminwang',
       's04-chinanews-nieganru','s05-xinhua-2026','s07-3gmuseum-huoguo',
       's08-cq-whlyw','s09-cng-lanyong','s10-cass-zhangjian',
       's11-nongyekaogu-yushuai','s12-gmw-yaoweijun','s16-meiweisichuan',
       's18-nongyekaogu-wangmeng','s19-minzuxuekan-xiaokunbing',
       's20-nanningzhiye-liaoxinyue','s21-zhongguotiaowei-ningjing',
       's22-hsscom-tang-ma','s23-technium-wan-dechsubha',
       's24-asian-anthro-mcdougall','s39-sdnews-jiugongge',
       's41-jiemian-jiugongge'])
       AND id <> uuid_generate_v5(
             '6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid,
             substring(citation_text from 2 for position(']' in citation_text) - 2));
    IF v_count > 0 THEN RAISE EXCEPTION 'P10 FAILED: % source row(s) carry an id that is not the derived one', v_count; END IF;
    v_passed := v_passed + 1;

  -- P11. Every venue's role is one the table allows.
    SELECT count(*) INTO v_bad
      FROM dish_venues v
     WHERE v.dish_id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
       AND v.role NOT IN ('credited_with','early_recorded','long_standing');
    IF v_bad > 0 THEN RAISE EXCEPTION 'P11 FAILED: % venue(s) carry an unknown role', v_bad; END IF;
    v_passed := v_passed + 1;

  -- The witness.
    RAISE NOTICE 'GUS246_DEPTH_PROOFS: % passed, 0 failed', v_passed;

  -- The state, for a human reading the log.
    RAISE NOTICE '  culture items   8  (the ceiling)';
    RAISE NOTICE '  venues          5  (the ceiling)';
    RAISE NOTICE '  name forms      8  (the ceiling)';
    RAISE NOTICE '  stories         6  (the ceiling)';
    RAISE NOTICE '  sources        21  (the pilot set)';
END
$$;

COMMIT;
