-- Rollback of gus-284. Puts back exactly the texts it replaced, the note
-- "[Source: Wikipedia ...]" included, so use it only to undo a faulty apply.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  SELECT count(*) INTO v_n FROM public.dishes WHERE id IN ('6d15c70e-e2be-453d-9ebf-1eb49e86cc53', 'dac9b58e-7190-47bb-983b-ebb4a246819b', '598b2b2f-4b34-423d-8344-fe2f39d17be7', '0b03727a-cf56-43eb-8688-22413e95d972', '5e76b357-7ceb-40e3-afd5-fb493f531526', '485cd99a-9019-5a63-8e33-73f0b68cbec6');
  IF v_n = 0 THEN
    RAISE NOTICE 'gus-284 down: none of the live dishes is in this database -- skipped cleanly';
    RETURN;
  ELSIF v_n <> 6 THEN
    RAISE EXCEPTION 'gus-284 down: found % of the six dishes', v_n;
  END IF;

  CREATE TEMP TABLE gus284_s (id uuid PRIMARY KEY, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus284_s VALUES
    ('25a8ba1a-c534-4ae5-a757-5b7dd557409b', $gus284$Aloo-gobi (also written aloo gobi or alu gobhi) is a dry vegetarian curry from the Indian subcontinent, made primarily with potatoes (aloo) and cauliflower (gobi) cooked with turmeric, cumin, coriander, ginger, garlic, and sometimes garam masala. $gus284$, $gus284$The name lists what is in the pan: aloo, potatoes, and gobi, cauliflower. $gus284$),
    ('66d4cc0f-30aa-4a0c-bd24-2fd4925cc7a4', $gus284$The dish's signature yellow color comes from turmeric; the name "aloo-gobi" simply names its two main ingredients in Hindi-Urdu. $gus284$, $gus284$They go into a base of onion, garlic, ginger, chilli and tomato, with ground turmeric, coriander and cumin. $gus284$),
    ('0fb06aab-060e-4eaa-a649-237f76d259b3', $gus284$It is one of the most common everyday vegetable dishes in North Indian and Pakistani home cooking, served with roti, paratha, or rice and dal.

$gus284$, $gus284$Little liquid is added, so the curry stays fairly dry.

$gus284$),
    ('f1232738-0c0c-4817-aa49-749c84c79936', $gus284$The vegetables are typically cut into small florets and cubes, par-cooked or pan-fried until lightly browned, then simmered with the spice base until the flavors meld and the vegetables are tender but not mushy. $gus284$, $gus284$There is no one recipe. $gus284$),
    ('7dbc3968-0182-4fe7-a3de-8d6323faa169', $gus284$Some versions include tomato, ginger, or fresh coriander. $gus284$, $gus284$Some cooks fry the potatoes and the cauliflower first, others blanch the florets. $gus284$),
    ('999906ff-56f1-42db-a38e-e0a8016a9873', $gus284$Aloo-gobi is vegan, inexpensive, and pantry-friendly, which has made it a staple in Indian homes and in Indian restaurants worldwide. $gus284$, $gus284$Some add grated coconut or curry leaves, and one Sindhi version uses pounded green garlic. $gus284$),
    ('952b9d22-05bc-47b4-bccc-98e92cf0c565', $gus284$It is one of the simplest and most recognizable Indian vegetable dishes.

$gus284$, $gus284$Indian bread or basmati rice goes with it, and raita, a chutney or a pickle.

$gus284$),
    ('c3fba638-a940-4c9c-b4c3-3b4fbcb13fa1', $gus284$Regional variations include Bengali aloo-phulkopi (with a thinner gravy, sometimes finished with ghee and garam masala), Punjabi versions that are particularly dry and use plenty of cumin, and South Indian renditions that incorporate coconut. $gus284$, $gus284$It may come from Punjab, one food writer says, but it is eaten all over India, and in the north it is a staple. $gus284$),
    ('6a3bfaa1-24cd-4fa9-a718-f6f686adba6a', $gus284$Some cooks add peas (aloo-gobi-matar) for extra sweetness and color. $gus284$, $gus284$Cauliflower came late to the country: by one account the first seeds were sown in 1822. $gus284$),
    ('80cfbafe-df9a-4c1c-89a5-2da8f4a11a77', $gus284$The dish's mild flavor and simple ingredient list make it a popular choice for travelers in India, and a common first introduction to Indian home cooking for those unfamiliar with the cuisine.

$gus284$, $gus284$In 1852 a cookbook printed in Bombay put it into fish curry. $gus284$),
    ('eedcf6f4-bcef-4923-ac6d-c410f80df1c0', $gus284$[Source: Wikipedia — Aloo gobhi, accessed 2026-10-17, https://en.wikipedia.org/wiki/Aloo_gobhi]$gus284$, $gus284$When potatoes and cauliflower first met in one pan, no source read here says.$gus284$),
    ('3f76ebe0-7e1b-405a-accf-069da3ab1d3b', $gus284$Chole-bhature is a North Indian dish pairing a spiced chickpea curry (chole or chana masala) with bhatura, a deep-fried leavened flatbread made from maida (refined wheat flour), yogurt, and a little baking soda. $gus284$, $gus284$Two things share the plate: chole, a spicy chickpea curry, and bhature, a fried bread. $gus284$),
    ('534d40eb-e281-48fe-8647-b7027785eea7', $gus284$The combination is a classic Punjabi breakfast or lunch, often served with sliced onions, green chilies, and a wedge of lemon. $gus284$, $gus284$The dough is leavened, rolled into a thin disk or an oval, and dropped into very hot oil. $gus284$),
    ('39e8f624-8a65-4b7f-9c0e-c0a3e03eea20', $gus284$The contrast of the fluffy, slightly sour, oily bread with the warm, earthy chickpea curry is the appeal.

$gus284$, $gus284$There it blows up like a balloon.

$gus284$),
    ('7c6db22f-3971-4df2-bb92-6dffadd7d70b', $gus284$Chickpea curries of this style have Mughal-era roots, with similar dishes found across North India, Pakistan, and the diaspora. $gus284$, $gus284$The chickpeas for it are boiled and then tempered with tomatoes, onions and garlic. $gus284$),
    ('373ba8ef-2398-49e5-94ef-082a4dfdb7f4', $gus284$The combination with bhatura, which originated in Punjab, gave the dish its modern identity, and it is now a fixture of street food stalls, dhabas, and family kitchens across the region. $gus284$, $gus284$In Delhi the packet to take home comes with pickled carrots, green chillies, onions and slivers of ginger. $gus284$),
    ('ee2e39e2-72b6-4b5e-88c9-718ea94996d1', $gus284$In Delhi and surrounding states, chole-bhature is a popular weekend breakfast, often served in large portions at roadside eateries that specialize in it.

$gus284$, $gus284$By tradition this is a breakfast, but the stalls fry all day.

$gus284$),
    ('060bff10-682b-454d-b10e-1b9677d24410', $gus284$The chickpea curry is flavored with a base of onion, tomato, ginger, garlic, and a warming blend of spices that typically includes cumin, coriander, amchur (dried mango powder), garam masala, and sometimes anardana (dried pomegranate seeds). $gus284$, $gus284$The dish comes from Punjab. $gus284$),
    ('38fdbb2f-b79f-4587-9f50-9e350cbc9e09', $gus284$The chickpeas are usually cooked until very soft, so the gravy is thick and rich. $gus284$, $gus284$How it reached Delhi is told in two ways. $gus284$),
    ('92d77e08-a1d9-4fe0-845b-2593e9851fb9', $gus284$Bhatura, by contrast, is quick to make — the dough is allowed to rise briefly, then shaped into small ovals and deep-fried until puffed and blistered. $gus284$, $gus284$One report says that Punjabi refugees brought it at Partition, in 1947. $gus284$),
    ('841c6a69-14ba-4efe-b957-fe860853fc0e', $gus284$The combination is a popular celebratory dish, often served at weddings, festivals, and Sunday family meals across the Punjab and Delhi.

$gus284$, $gus284$The historian Pushpesh Pant says that it had found its place in the city before that. $gus284$),
    ('31495fae-b084-45e0-9e5a-fb2f097b1dcb', $gus284$[Source: Wikipedia — Chole bhature, accessed 2026-10-17, https://en.wikipedia.org/wiki/Chole_bhature]$gus284$, $gus284$One family that sells nothing else began with a pushcart in Paharganj in the early 1950s.$gus284$),
    ('622907ff-2653-4f3d-8e8f-87fa2117f071', $gus284$Masala dosa is a crisp South Indian crepe made from a fermented rice-and-lentil batter, stuffed with a spiced potato-and-onion filling. $gus284$, $gus284$A thin pancake of fermented rice and lentils is folded over a spiced potato filling. $gus284$),
    ('127e4b36-7fcc-478c-9f9e-dbd31788a098', $gus284$The dosa itself is golden and lacy, spread thin on a hot griddle with ghee or oil, while the filling — known as "aloo bhaji" or "masala" — is a fragrant mixture of boiled potatoes, mustard seeds, cumin, turmeric, curry leaves, ginger, and green chilies, often finished with fresh coriander and a squeeze of lemon.

$gus284$, $gus284$The batter ferments for hours, and the pancake browns on an oiled griddle. $gus284$),
    ('9ce66c82-c899-4955-8a1c-a064943ca9cf', $gus284$The dish is most strongly associated with Karnataka and Tamil Nadu, and is one of the most widely consumed breakfast items in South India, found in udupi restaurants, darshinis, and street stalls across cities like Bangalore, Chennai, and Mangalore. $gus284$, $gus284$Without the potato it is a plain dosa.

$gus284$),
    ('252057ea-a5b8-46bc-8e94-fb55a4b10223', $gus284$It is also one of the most internationally recognizable South Indian dishes, served in Indian restaurants worldwide. $gus284$, $gus284$That difference matters: the plain dosa is everyday food at home, while the masala dosa belongs to an outing and a restaurant. $gus284$),
    ('b47d13e3-8ff0-410f-8cc2-d6bc0eca0fda', $gus284$The combination of the tangy, crisp crepe with the soft, spiced potato filling is what makes masala dosa distinct from plain dosa or other stuffed variants.

$gus284$, $gus284$It is a young dish. $gus284$),
    ('04645ac7-c7e6-4d48-a2ed-bc673b4b00e9', $gus284$The potato filling is the heart of the dish: potatoes are boiled, cubed, and tossed with tempered spices (mustard seeds, urad dal, curry leaves, dried red chilies) and aromatics like ginger, green chili, and onion. $gus284$, $gus284$In the late 1940s, when it was just becoming popular in Bangalore and Mysore, the Kannada poet P. T. Narasimhachar mocked city people who could not bear to see a villager eat one. $gus284$),
    ('3e7ffb23-b258-43c8-bc3e-f0e75c9fbb2c', $gus284$A squeeze of lemon and a handful of fresh coriander finish the filling with brightness. $gus284$, $gus284$In 1949 a Bombay newspaper joked that masala dosa was the symbol of Karnataka.

$gus284$),
    ('b5292cf9-e319-458f-bb92-c62a2a01a906', $gus284$The dosa itself is made from the same rice-and-urad-dal batter as plain dosa, fermented overnight for a tangy flavor, and spread thin on a hot tava with ghee. $gus284$, $gus284$By 1961 it stood on a price list of the hotels of Madras. $gus284$),
    ('0d072065-7ef7-4446-be41-b332f3f81307', $gus284$Together, the contrast of textures and flavors — crisp and soft, tangy and savory, slightly sweet and slightly spicy — defines the dish.

$gus284$, $gus284$In 1964 the American magazine House & Garden printed a recipe for it, with yellow split peas. $gus284$),
    ('4f7045f8-8b78-47d7-8234-f684c73917c6', $gus284$[Source: Wikipedia — Masala dosa, accessed 2026-10-17, https://en.wikipedia.org/wiki/Masala_dosa]$gus284$, $gus284$Several stories name an inventor; no record from the time has been found for any of them.$gus284$),
    ('09875d24-bab6-4e30-ac11-5159e64a1c35', $gus284$Palak paneer is a North Indian curry of paneer (a fresh, non-melting Indian cheese) in a thick, smooth gravy made from puréed spinach (palak in Hindi). $gus284$, $gus284$Palak is the Hindi word for spinach, and paneer is fresh Indian cheese. $gus284$),
    ('e9765e99-83d9-4684-8e3f-6acfea19e704', $gus284$The spinach is blanched and blended with onion, tomato, ginger, garlic, and green chili, then simmered with cubed paneer, cream or butter, and finishing spices such as garam masala and kasuri methi (dried fenugreek leaves). $gus284$, $gus284$Cubes of the cheese simmer in a smooth sauce of spinach, onions, herbs and spices. $gus284$),
    ('258051c6-af20-4b42-b3c1-80ff377cbcc6', $gus284$The result is a deep green, mildly spiced, creamy dish that pairs especially well with roti, naan, or jeera rice.

$gus284$, $gus284$The spinach is often blanched first. $gus284$),
    ('b3736d9c-64c3-48e2-a40f-ee619281f611', $gus284$Palak paneer is a staple of Punjabi cuisine and is widely served in Indian restaurants globally. $gus284$, $gus284$Then it is puréed, which makes the sauce smooth.

$gus284$),
    ('1bd7bfec-2ede-4e9c-8b4f-702f8826dd0b', $gus284$The dish is closely related to saag paneer, which uses a mixture of slow-cooked greens rather than just spinach, and to palak chhena, the Eastern-Indian variant that uses chhena (a softer, crumblier fresh cheese) instead of paneer. $gus284$, $gus284$Flatbreads such as roti, naan or paratha go with it. $gus284$),
    ('2d346bec-3baa-4d5b-9ce1-f085e9a58793', $gus284$A vegetarian staple, palak paneer is a popular source of protein, calcium, and iron in vegetarian Indian diets.

$gus284$, $gus284$So does rice with cumin.

$gus284$),
    ('c5b12739-d02b-4a77-9295-4186095134e0', $gus284$The vivid green color of the gravy comes from fresh spinach, ideally blanched briefly to set the color before being puréed. $gus284$, $gus284$The dish is counted among the food of Punjab. $gus284$),
    ('297b2642-9b2c-49d4-8de2-817f5a2be2e9', $gus284$A pinch of kasuri methi added at the end provides an earthy, slightly bitter aroma that is characteristic of the dish and distinguishes it from a generic spinach curry. $gus284$, $gus284$Its closest relative there is made with mustard greens: sarson ka saag. $gus284$),
    ('e7542f3f-e6c1-4af0-99fd-549849759960', $gus284$Paneer, the cheese, is made by curdling milk with lemon juice or vinegar, then draining and pressing the curds; it holds its shape during cooking and provides a chewy, mild counterpoint to the rich gravy. $gus284$, $gus284$With several kinds of greens it is saag paneer; with spinach alone it is palak paneer. $gus284$),
    ('026961bd-3797-43c3-a67d-c1bd0981b050', $gus284$The dish is sometimes made with spinach alone and sometimes with a blend of spinach and other greens such as mustard greens or fenugreek, depending on the region and the cook.

$gus284$, $gus284$The oldest mention found so far is in a list of recipes in the Calcutta weekly Sunday, from 1974. $gus284$),
    ('ebedc6de-1749-469e-8328-c38cc4d085e3', $gus284$[Source: Wikipedia — Palak paneer, accessed 2026-10-17, https://en.wikipedia.org/wiki/Palak_paneer]$gus284$, $gus284$The dish may well be older.$gus284$),
    ('883f4c2e-7cee-456e-9a5b-e0aea490580c', $gus284$Vada is a broad category of savory, fried snacks from South India, typically made from a batter or dough of lentils, chickpeas, or other legumes, sometimes combined with vegetables and spices. $gus284$, $gus284$Vada is a family of snacks, not one dish. $gus284$),
    ('805624df-40ab-4634-b17a-4b765475f40c', $gus284$The most common forms are medu vada (made from urad dal, shaped like a doughnut, and crisp outside with a soft interior), masala vada (a flatter, spiced chickpea-pea patty), and dahi vada (vadas soaked in yogurt and topped with chutneys). $gus284$, $gus284$Pulses are soaked, made into a batter, shaped and deep-fried. $gus284$),
    ('677c64b1-ae87-476a-a455-7d1986fe81bf', $gus284$Vadas are typically served as breakfast or snack food, accompanied by coconut chutney and sambar.

$gus284$, $gus284$Split chickpeas, yellow pigeon peas or black gram can be used. $gus284$),
    ('50c47e4c-0c80-4d71-ab53-c46a66f07800', $gus284$The dish's roots are ancient: lentil-based fried foods similar to vada are mentioned in early Tamil and Sanskrit literature, and the term appears in South Indian texts dating back over a thousand years. $gus284$, $gus284$The shape is a ball or a ring, and by tradition a banana leaf serves as the mould. $gus284$),
    ('f662ae29-6972-45d1-b992-4c90b4139b59', $gus284$Today vadas are sold by street vendors, served in restaurants, and made at home across South India, and have become familiar to international audiences through South Indian restaurants and diaspora communities. $gus284$, $gus284$Done well, it is crisp outside and soft inside. $gus284$),
    ('896254a5-b609-421a-9313-b5325ea01d13', $gus284$They are sometimes stuffed or topped with vegetables, peanuts, or coconut, reflecting regional variation.

$gus284$, $gus284$Masala vadai is flat and round, with no hole in the middle.

$gus284$),
    ('47ab6c53-a844-4045-b388-31cd5196d588', $gus284$The texture of a vada is its signature: crisp on the outside from a brief deep-frying, soft and airy on the inside from the fermented batter and the steam released during cooking. $gus284$, $gus284$The family is old. $gus284$),
    ('6fdd3e43-be3c-4ff1-8f2c-1c3655b6b22c', $gus284$Medu vada — perhaps the most common form — is made from a wet batter of urad dal, green chilies, ginger, curry leaves, and black pepper, dropped by spoonful into hot oil. $gus284$, $gus284$The National Library of Singapore names an early form, vataka, in the ancient Dharmasutras. $gus284$),
    ('023728bf-4017-4deb-a54b-de57311b92b7', $gus284$The batter is naturally light because the dal is ground to a fluffy, aerated paste. $gus284$, $gus284$The Manasollasa, a Sanskrit work of the 12th century, describes one of black gram with asafoetida, salt and pepper, fried in butter or oil.

$gus284$),
    ('db2da55b-8f75-4fb7-b62e-aed86c0b5792', $gus284$Vadas are sometimes served soaked (dahi vada), in a sambar (sambar vada), or as part of a thali. $gus284$, $gus284$In 1961 vadai stood on a price list of the hotels of Madras. $gus284$),
    ('a93a251b-4d7b-4967-94b7-a4e33fb29c01', $gus284$The dish is also a popular temple food, made as a daily offering in many South Indian Hindu temples.

$gus284$, $gus284$It is an everyday snack, and Hindu families also offer it to the gods. $gus284$),
    ('1d13eef6-9486-4abb-a66b-ba4a27cfa5ee', $gus284$[Source: Wikipedia — Vada (food), accessed 2026-10-17, https://en.wikipedia.org/wiki/Vada_(food)]$gus284$, $gus284$At festivals such as Deepavali it is on the table.$gus284$),
    ('421b8244-c3f1-4b82-b00b-4492e85f6733', $gus284$A Goan curry of Portuguese origin: meat (traditionally pork) marinated in vinegar, garlic, and Kashmiri chili, then cooked with onions, ginger, and warm spices. $gus284$, $gus284$Meat steeped in vinegar, garlic, chilli and ginger, then simmered until tender. $gus284$),
    ('cc44eb55-4d1c-47b3-8ca5-83b480bfc424', $gus284$The Portuguese carne de vinha d'alhos became vindaloo over centuries.$gus284$, $gus284$This curry of Goa goes back to a Portuguese dish, carne de vinha d'alhos.$gus284$),
    ('08f3f930-4bb5-482e-b799-15e3c99c330c', $gus284$Vindaloo is a pungent, vinegar-based curry best known today in its British-Indian restaurant form, but its roots lie in colonial Goa. $gus284$, $gus284$The name comes from Portuguese: carne de vinha d'alhos, meat in wine and garlic. $gus284$),
    ('bf9e6e21-2f5f-4254-b3a2-aa9645d55e70', $gus284$Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. $gus284$, $gus284$The Portuguese took Goa in 1510. $gus284$),
    ('36863c22-33a2-4474-8d16-73f9550a74b4', $gus284$The name "vindaloo" comes from the Portuguese vinha d'alhos ("wine and garlic"). $gus284$, $gus284$India had no wine vinegar, so Franciscan priests, it is told, fermented their own from palm wine. $gus284$),
    ('e0c36267-a523-41bc-b494-c0c6e5778698', $gus284$When the dish traveled to the UK with Goan migrants in the 19th and 20th centuries, it became a fixture of British curry houses, often served as the hottest item on the menu, far spicier than the Goan original.

$gus284$, $gus284$The chillies came from the Americas, through the same empire.

$gus284$),
    ('0292194c-ac5c-41af-ab93-61553028773b', $gus284$Traditional Goan vindaloo is tangy rather than fiery, with pork as the most common meat, flavored with vinegar, garlic, ginger, cumin, mustard seeds, and a small amount of Kashmiri chili for color and warmth. $gus284$, $gus284$The meat lies in vinegar and ground spices before it is cooked: eighteen to twenty-four hours in a Calcutta cookbook of 1869. $gus284$),
    ('72efcd3e-d836-4c5c-afaf-c81780662878', $gus284$The British restaurant version, popularised from the 1970s onward, typically uses more chili, sometimes tomato, and lamb or chicken. $gus284$, $gus284$That book calls it a “well-known Portuguese curry” and makes it with beef, pork or duck. $gus284$),
    ('5833e736-a3ca-407c-8bea-4619a65a070c', $gus284$The dish is now common across South Asia, the UK, and globally in Indian restaurants, and remains closely associated with Goan Catholic cuisine.

$gus284$, $gus284$None of its recipes has potato. $gus284$),
    ('72e7bf8b-a61e-454f-bdde-ad95df830bfb', $gus284$In Goa itself, vindaloo is traditionally eaten with sannas (steamed rice cakes) or pão (Portuguese-influenced bread), and is considered a festive dish, especially around Christmas. $gus284$, $gus284$The name sounds like aloo, the Hindi word for potato, but alhos means garlic.

$gus284$),
    ('455c4f38-d54d-4fe7-a007-6f305b1bf602', $gus284$The sharp vinegar-based marinade was originally a preservation technique, useful in a tropical climate before refrigeration. $gus284$, $gus284$In England the dish changed: the historian Lizzie Collingham writes that the vinegar and the marinating went, and the chillies took over. $gus284$),
    ('d0fc6073-a03e-4111-9439-7059bebb70b8', $gus284$The dish's global reputation for extreme heat is, in large part, a British invention: restaurants used vindaloo as the "hottest curry" on their menus, and many diners ordered it as a test of fortitude, which encouraged ever-more-aggressive spicing in the restaurant version.

$gus284$, $gus284$In Goa, she adds, many versions still keep the heat in check. $gus284$),
    ('490fd425-f79d-488c-a7df-1a52569a8997', $gus284$[Source: Wikipedia — Vindaloo, accessed 2026-10-17, https://en.wikipedia.org/wiki/Vindaloo]$gus284$, $gus284$One Goan cook today uses homemade coconut vinegar and warns against tomato purée.$gus284$);
  CREATE TEMP TABLE gus284_c (dish uuid, field text, o text NOT NULL, n text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus284_c VALUES
    ('6d15c70e-e2be-453d-9ebf-1eb49e86cc53', 'long', $gus284$Aloo-gobi (also written aloo gobi or alu gobhi) is a dry vegetarian curry from the Indian subcontinent, made primarily with potatoes (aloo) and cauliflower (gobi) cooked with turmeric, cumin, coriander, ginger, garlic, and sometimes garam masala. The dish's signature yellow color comes from turmeric; the name "aloo-gobi" simply names its two main ingredients in Hindi-Urdu. It is one of the most common everyday vegetable dishes in North Indian and Pakistani home cooking, served with roti, paratha, or rice and dal.

The vegetables are typically cut into small florets and cubes, par-cooked or pan-fried until lightly browned, then simmered with the spice base until the flavors meld and the vegetables are tender but not mushy. Some versions include tomato, ginger, or fresh coriander. Aloo-gobi is vegan, inexpensive, and pantry-friendly, which has made it a staple in Indian homes and in Indian restaurants worldwide. It is one of the simplest and most recognizable Indian vegetable dishes.

Regional variations include Bengali aloo-phulkopi (with a thinner gravy, sometimes finished with ghee and garam masala), Punjabi versions that are particularly dry and use plenty of cumin, and South Indian renditions that incorporate coconut. Some cooks add peas (aloo-gobi-matar) for extra sweetness and color. The dish's mild flavor and simple ingredient list make it a popular choice for travelers in India, and a common first introduction to Indian home cooking for those unfamiliar with the cuisine.

[Source: Wikipedia — Aloo gobhi, accessed 2026-10-17, https://en.wikipedia.org/wiki/Aloo_gobhi]$gus284$, $gus284$The name lists what is in the pan: aloo, potatoes, and gobi, cauliflower. They go into a base of onion, garlic, ginger, chilli and tomato, with ground turmeric, coriander and cumin. Little liquid is added, so the curry stays fairly dry.

There is no one recipe. Some cooks fry the potatoes and the cauliflower first, others blanch the florets. Some add grated coconut or curry leaves, and one Sindhi version uses pounded green garlic. Indian bread or basmati rice goes with it, and raita, a chutney or a pickle.

It may come from Punjab, one food writer says, but it is eaten all over India, and in the north it is a staple. Cauliflower came late to the country: by one account the first seeds were sown in 1822. In 1852 a cookbook printed in Bombay put it into fish curry. When potatoes and cauliflower first met in one pan, no source read here says.$gus284$),
    ('dac9b58e-7190-47bb-983b-ebb4a246819b', 'long', $gus284$Chole-bhature is a North Indian dish pairing a spiced chickpea curry (chole or chana masala) with bhatura, a deep-fried leavened flatbread made from maida (refined wheat flour), yogurt, and a little baking soda. The combination is a classic Punjabi breakfast or lunch, often served with sliced onions, green chilies, and a wedge of lemon. The contrast of the fluffy, slightly sour, oily bread with the warm, earthy chickpea curry is the appeal.

Chickpea curries of this style have Mughal-era roots, with similar dishes found across North India, Pakistan, and the diaspora. The combination with bhatura, which originated in Punjab, gave the dish its modern identity, and it is now a fixture of street food stalls, dhabas, and family kitchens across the region. In Delhi and surrounding states, chole-bhature is a popular weekend breakfast, often served in large portions at roadside eateries that specialize in it.

The chickpea curry is flavored with a base of onion, tomato, ginger, garlic, and a warming blend of spices that typically includes cumin, coriander, amchur (dried mango powder), garam masala, and sometimes anardana (dried pomegranate seeds). The chickpeas are usually cooked until very soft, so the gravy is thick and rich. Bhatura, by contrast, is quick to make — the dough is allowed to rise briefly, then shaped into small ovals and deep-fried until puffed and blistered. The combination is a popular celebratory dish, often served at weddings, festivals, and Sunday family meals across the Punjab and Delhi.

[Source: Wikipedia — Chole bhature, accessed 2026-10-17, https://en.wikipedia.org/wiki/Chole_bhature]$gus284$, $gus284$Two things share the plate: chole, a spicy chickpea curry, and bhature, a fried bread. The dough is leavened, rolled into a thin disk or an oval, and dropped into very hot oil. There it blows up like a balloon.

The chickpeas for it are boiled and then tempered with tomatoes, onions and garlic. In Delhi the packet to take home comes with pickled carrots, green chillies, onions and slivers of ginger. By tradition this is a breakfast, but the stalls fry all day.

The dish comes from Punjab. How it reached Delhi is told in two ways. One report says that Punjabi refugees brought it at Partition, in 1947. The historian Pushpesh Pant says that it had found its place in the city before that. One family that sells nothing else began with a pushcart in Paharganj in the early 1950s.$gus284$),
    ('598b2b2f-4b34-423d-8344-fe2f39d17be7', 'long', $gus284$Masala dosa is a crisp South Indian crepe made from a fermented rice-and-lentil batter, stuffed with a spiced potato-and-onion filling. The dosa itself is golden and lacy, spread thin on a hot griddle with ghee or oil, while the filling — known as "aloo bhaji" or "masala" — is a fragrant mixture of boiled potatoes, mustard seeds, cumin, turmeric, curry leaves, ginger, and green chilies, often finished with fresh coriander and a squeeze of lemon.

The dish is most strongly associated with Karnataka and Tamil Nadu, and is one of the most widely consumed breakfast items in South India, found in udupi restaurants, darshinis, and street stalls across cities like Bangalore, Chennai, and Mangalore. It is also one of the most internationally recognizable South Indian dishes, served in Indian restaurants worldwide. The combination of the tangy, crisp crepe with the soft, spiced potato filling is what makes masala dosa distinct from plain dosa or other stuffed variants.

The potato filling is the heart of the dish: potatoes are boiled, cubed, and tossed with tempered spices (mustard seeds, urad dal, curry leaves, dried red chilies) and aromatics like ginger, green chili, and onion. A squeeze of lemon and a handful of fresh coriander finish the filling with brightness. The dosa itself is made from the same rice-and-urad-dal batter as plain dosa, fermented overnight for a tangy flavor, and spread thin on a hot tava with ghee. Together, the contrast of textures and flavors — crisp and soft, tangy and savory, slightly sweet and slightly spicy — defines the dish.

[Source: Wikipedia — Masala dosa, accessed 2026-10-17, https://en.wikipedia.org/wiki/Masala_dosa]$gus284$, $gus284$A thin pancake of fermented rice and lentils is folded over a spiced potato filling. The batter ferments for hours, and the pancake browns on an oiled griddle. Without the potato it is a plain dosa.

That difference matters: the plain dosa is everyday food at home, while the masala dosa belongs to an outing and a restaurant. It is a young dish. In the late 1940s, when it was just becoming popular in Bangalore and Mysore, the Kannada poet P. T. Narasimhachar mocked city people who could not bear to see a villager eat one. In 1949 a Bombay newspaper joked that masala dosa was the symbol of Karnataka.

By 1961 it stood on a price list of the hotels of Madras. In 1964 the American magazine House & Garden printed a recipe for it, with yellow split peas. Several stories name an inventor; no record from the time has been found for any of them.$gus284$),
    ('0b03727a-cf56-43eb-8688-22413e95d972', 'long', $gus284$Palak paneer is a North Indian curry of paneer (a fresh, non-melting Indian cheese) in a thick, smooth gravy made from puréed spinach (palak in Hindi). The spinach is blanched and blended with onion, tomato, ginger, garlic, and green chili, then simmered with cubed paneer, cream or butter, and finishing spices such as garam masala and kasuri methi (dried fenugreek leaves). The result is a deep green, mildly spiced, creamy dish that pairs especially well with roti, naan, or jeera rice.

Palak paneer is a staple of Punjabi cuisine and is widely served in Indian restaurants globally. The dish is closely related to saag paneer, which uses a mixture of slow-cooked greens rather than just spinach, and to palak chhena, the Eastern-Indian variant that uses chhena (a softer, crumblier fresh cheese) instead of paneer. A vegetarian staple, palak paneer is a popular source of protein, calcium, and iron in vegetarian Indian diets.

The vivid green color of the gravy comes from fresh spinach, ideally blanched briefly to set the color before being puréed. A pinch of kasuri methi added at the end provides an earthy, slightly bitter aroma that is characteristic of the dish and distinguishes it from a generic spinach curry. Paneer, the cheese, is made by curdling milk with lemon juice or vinegar, then draining and pressing the curds; it holds its shape during cooking and provides a chewy, mild counterpoint to the rich gravy. The dish is sometimes made with spinach alone and sometimes with a blend of spinach and other greens such as mustard greens or fenugreek, depending on the region and the cook.

[Source: Wikipedia — Palak paneer, accessed 2026-10-17, https://en.wikipedia.org/wiki/Palak_paneer]$gus284$, $gus284$Palak is the Hindi word for spinach, and paneer is fresh Indian cheese. Cubes of the cheese simmer in a smooth sauce of spinach, onions, herbs and spices. The spinach is often blanched first. Then it is puréed, which makes the sauce smooth.

Flatbreads such as roti, naan or paratha go with it. So does rice with cumin.

The dish is counted among the food of Punjab. Its closest relative there is made with mustard greens: sarson ka saag. With several kinds of greens it is saag paneer; with spinach alone it is palak paneer. The oldest mention found so far is in a list of recipes in the Calcutta weekly Sunday, from 1974. The dish may well be older.$gus284$),
    ('5e76b357-7ceb-40e3-afd5-fb493f531526', 'long', $gus284$Vada is a broad category of savory, fried snacks from South India, typically made from a batter or dough of lentils, chickpeas, or other legumes, sometimes combined with vegetables and spices. The most common forms are medu vada (made from urad dal, shaped like a doughnut, and crisp outside with a soft interior), masala vada (a flatter, spiced chickpea-pea patty), and dahi vada (vadas soaked in yogurt and topped with chutneys). Vadas are typically served as breakfast or snack food, accompanied by coconut chutney and sambar.

The dish's roots are ancient: lentil-based fried foods similar to vada are mentioned in early Tamil and Sanskrit literature, and the term appears in South Indian texts dating back over a thousand years. Today vadas are sold by street vendors, served in restaurants, and made at home across South India, and have become familiar to international audiences through South Indian restaurants and diaspora communities. They are sometimes stuffed or topped with vegetables, peanuts, or coconut, reflecting regional variation.

The texture of a vada is its signature: crisp on the outside from a brief deep-frying, soft and airy on the inside from the fermented batter and the steam released during cooking. Medu vada — perhaps the most common form — is made from a wet batter of urad dal, green chilies, ginger, curry leaves, and black pepper, dropped by spoonful into hot oil. The batter is naturally light because the dal is ground to a fluffy, aerated paste. Vadas are sometimes served soaked (dahi vada), in a sambar (sambar vada), or as part of a thali. The dish is also a popular temple food, made as a daily offering in many South Indian Hindu temples.

[Source: Wikipedia — Vada (food), accessed 2026-10-17, https://en.wikipedia.org/wiki/Vada_(food)]$gus284$, $gus284$Vada is a family of snacks, not one dish. Pulses are soaked, made into a batter, shaped and deep-fried. Split chickpeas, yellow pigeon peas or black gram can be used. The shape is a ball or a ring, and by tradition a banana leaf serves as the mould. Done well, it is crisp outside and soft inside. Masala vadai is flat and round, with no hole in the middle.

The family is old. The National Library of Singapore names an early form, vataka, in the ancient Dharmasutras. The Manasollasa, a Sanskrit work of the 12th century, describes one of black gram with asafoetida, salt and pepper, fried in butter or oil.

In 1961 vadai stood on a price list of the hotels of Madras. It is an everyday snack, and Hindu families also offer it to the gods. At festivals such as Deepavali it is on the table.$gus284$),
    ('485cd99a-9019-5a63-8e33-73f0b68cbec6', 'short', $gus284$A Goan curry of Portuguese origin: meat (traditionally pork) marinated in vinegar, garlic, and Kashmiri chili, then cooked with onions, ginger, and warm spices. The Portuguese carne de vinha d'alhos became vindaloo over centuries.$gus284$, $gus284$Meat steeped in vinegar, garlic, chilli and ginger, then simmered until tender. This curry of Goa goes back to a Portuguese dish, carne de vinha d'alhos.$gus284$),
    ('485cd99a-9019-5a63-8e33-73f0b68cbec6', 'long', $gus284$Vindaloo is a pungent, vinegar-based curry best known today in its British-Indian restaurant form, but its roots lie in colonial Goa. Portuguese settlers in the 16th century brought carne de vinha d'alhos — meat marinated in wine vinegar and garlic — to India's west coast, where local cooks adapted the recipe using palm vinegar and Kashmiri chilies. The name "vindaloo" comes from the Portuguese vinha d'alhos ("wine and garlic"). When the dish traveled to the UK with Goan migrants in the 19th and 20th centuries, it became a fixture of British curry houses, often served as the hottest item on the menu, far spicier than the Goan original.

Traditional Goan vindaloo is tangy rather than fiery, with pork as the most common meat, flavored with vinegar, garlic, ginger, cumin, mustard seeds, and a small amount of Kashmiri chili for color and warmth. The British restaurant version, popularised from the 1970s onward, typically uses more chili, sometimes tomato, and lamb or chicken. The dish is now common across South Asia, the UK, and globally in Indian restaurants, and remains closely associated with Goan Catholic cuisine.

In Goa itself, vindaloo is traditionally eaten with sannas (steamed rice cakes) or pão (Portuguese-influenced bread), and is considered a festive dish, especially around Christmas. The sharp vinegar-based marinade was originally a preservation technique, useful in a tropical climate before refrigeration. The dish's global reputation for extreme heat is, in large part, a British invention: restaurants used vindaloo as the "hottest curry" on their menus, and many diners ordered it as a test of fortitude, which encouraged ever-more-aggressive spicing in the restaurant version.

[Source: Wikipedia — Vindaloo, accessed 2026-10-17, https://en.wikipedia.org/wiki/Vindaloo]$gus284$, $gus284$The name comes from Portuguese: carne de vinha d'alhos, meat in wine and garlic. The Portuguese took Goa in 1510. India had no wine vinegar, so Franciscan priests, it is told, fermented their own from palm wine. The chillies came from the Americas, through the same empire.

The meat lies in vinegar and ground spices before it is cooked: eighteen to twenty-four hours in a Calcutta cookbook of 1869. That book calls it a “well-known Portuguese curry” and makes it with beef, pork or duck. None of its recipes has potato. The name sounds like aloo, the Hindi word for potato, but alhos means garlic.

In England the dish changed: the historian Lizzie Collingham writes that the vinegar and the marinating went, and the chillies took over. In Goa, she adds, many versions still keep the heat in check. One Goan cook today uses homemade coconut vinegar and warns against tomato purée.$gus284$);

  DELETE FROM public.citations WHERE id IN ('155d7319-850f-5116-8eb9-f0386d23c15d', '9faa05e2-8cf2-5e16-aa2a-67a6ad17a21a', '95d387c9-4a4d-59a7-bbe9-1752ce08072a', 'ca290af9-1a7d-557c-baab-dd760c7d29d7', 'b8060f97-e956-518a-9d5c-f0ba71b3b58a', 'f69a0247-7bd8-5e55-9ea1-3df59f295731', 'e7cfd5ba-967f-59cf-8fbf-fbe1329895c8', 'f993c1bd-6e23-5b1d-8264-be1f4de84faf', '3bd57be9-471b-57e9-8631-609f964d055c', '62b9be55-48d0-5530-87dc-fe39cba72025', 'b62b93a1-7169-51bf-85ac-6866350dbbfa', '54b601bb-6946-5941-80d5-5c1e154265c8', '4dbf0561-897b-5c83-b7ca-d5f40b335650', '52f9dcd8-0e83-5ded-8a99-352f46caa1a1', '962da485-8cd0-53c2-abf2-e5a8d9f4b2be', '4b2a29cc-36c2-5851-a38f-84c004d3cb5c', '1429eeeb-d32c-5b6f-b4c1-ef9e763dce45', '1c6761e0-6a3f-5449-b30d-6eab11fa9a0a', '7d5ad42d-c882-5f44-9daf-821f81a919ec', 'e00fe730-d7eb-55ee-ba94-26c7d964e101', '2f1bfb43-a6fc-5500-9983-d4257dc770d5');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.description_sentences s SET text = e.o FROM gus284_s e WHERE s.id = e.id AND s.text = e.n AND e.n <> e.o;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET long_description = e.o, updated_at = now() FROM gus284_c e WHERE d.id = e.dish AND e.field = 'long' AND d.long_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET short_description = e.o, updated_at = now() FROM gus284_c e WHERE d.id = e.dish AND e.field = 'short' AND d.short_description = e.n;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  DELETE FROM public.sources s
   WHERE s.id IN ('053091c2-1da6-58ca-b15d-a09c2adb4c2c', '72e33069-71c2-58a3-88be-5fdc8fd72336', '84964d9a-c901-538c-808b-d0bbd9d365c5', '98f48782-4c65-5b33-a27d-75183c0bb8f2', 'c34f3154-1d3f-513a-b595-5a7f440cd178', 'eb16a3e1-6b09-5f0c-baca-90246aec88dd', '3514a9b6-2190-5e34-ad3b-61c01f21412c', '04432749-0b56-51a9-889c-eb6e128c96f7', '77eb1244-70b1-5a4e-b24e-c36269a200bc', '94ae6401-1fc2-5426-8256-3b70d56e6e2b')
     AND NOT EXISTS (SELECT 1 FROM public.association_sources a WHERE a.source_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM public.citations c WHERE c.source_id = s.id);
  RAISE NOTICE 'gus-284 down: % change(s)', v_changed;
END $$;

COMMIT;
