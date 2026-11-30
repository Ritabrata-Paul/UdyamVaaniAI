import re
import unicodedata


# Names for the same kind of grocery. A match still needs a product in this shop.
GROCERY_WORDS = (
    "rice|chawal|chaval|chaal|chal|চাল|চালটা|চালের|চাউল|चावल|चांवल|அரிசி|బియ్యం|ಅಕ್ಕಿ|അരി|ચોખા|ਚੌਲ|ଚାଉଳ",
    "sugar|chini|cheeni|shakkar|sakkar|চিনি|চিনিটা|চিনির|चीनी|शक्कर|சர்க்கரை|చక్కెర|ಸಕ್ಕರೆ|പഞ്ചസാര|ખાંડ|ਖੰਡ|ଚିନି",
    "flour|atta|aata|atā|আটা|আটার|आटा|आटे|மாவு|పిండి|ಹಿಟ್ಟು|മാവ്|લોટ",
    "salt|namak|noon|nun|lobon|লবণ|নুন|नमक|உப்பு|ఉప్పు|ಉಪ್ಪು|ഉപ്പ്|મીઠું",
    "oil|tel|teil|তেল|তেলের|तेल|எண்ணெய்|నూనె|ಎಣ್ಣೆ|എണ്ണ|તેલ",
    "lentils|lentil|dal|daal|dhal|ডাল|ডালের|दाल|பருப்பு|పప్పు|ಬೇಳೆ|പരിപ്പ്|દાળ",
    "milk|doodh|dudh|দুধ|দুধের|दूध|பால்|పాలు|ಹಾಲು|പാൽ|દૂધ",
    "potato|potatoes|aloo|alu|আলু|আলুর|आलू|உருளைக்கிழங்கு|బంగాళాదుంప|ಆಲೂಗಡ್ಡೆ|ഉരുളക്കിഴങ്ങ്|બટાકા",
    "onion|onions|pyaz|pyaaz|peyaj|পেঁয়াজ|পেঁয়াজ|পিয়াজ|प्याज|प्याज़|வெங்காயம்|ఉల్లిపాయ|ಈರುಳ್ಳಿ|ഉള്ളി|ડુંગળી",
    "tea|chai|cha|চা|চায়ের|चाय|தேநீர்|టీ|ಚಹಾ|ചായ|ચા",
    "biscuit|biscuits|biskut|বিস্কুট|बिस्कुट|பிஸ்கட்|బిస్కెట్",
    "jaggery|gur|gud|গুড়|গুড়|गुड़|வெல்லம்|బెల్లం",
    "semolina|sooji|suji|rava|সুজি|सूजी|ரவை|రవ్వ",
)

VARIETY_WORDS = (
    "basmati|বাসমতি|बासमती", "sona masuri|sona masoori|সোনা মসুরি|सोना मसूरी", "gobindobhog|গোবিন্দভোগ",
    "brown|ব্রাউন|भूरी|ब्राउन", "white|সাদা|सफेद|सफ़ेद", "mustard|sarson|সরিষা|সরষে|सरसों",
    "sunflower|সূর্যমুখী|सूरजमुखी", "groundnut|peanut|বাদাম|मूंगफली", "soybean|সয়াবিন|सोयाबीन",
    "toor|arhar|তুর|তূর|अरहर", "masoor|মসুর|मसूर", "moong|মুগ|मूंग", "urad|উড়দ|उड़द",
)


def name_key(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    letters = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in text)
    return " ".join(letters.split())


GROCERIES = tuple(frozenset(map(name_key, group.split("|"))) for group in GROCERY_WORDS)
VARIETIES = tuple(frozenset(map(name_key, group.split("|"))) for group in VARIETY_WORDS)
GROCERY_NAMES = frozenset().union(*GROCERIES)


def terms_for(product):
    return {name_key(name) for name in [product["name"], *product.get("aliases", [])] if name.strip()}


def groups_in(text, groups):
    padded = " " + text + " "
    return {i for i, words in enumerate(groups) if any(f" {word} " in padded for word in words)}


def is_grocery_name(text):
    return name_key(text) in GROCERY_NAMES


def mentions_grocery(text):
    return bool(groups_in(name_key(text), GROCERIES))


def mentions_multiple_groceries(text):
    normalized = name_key(text)
    conjunction = re.search(r"(?<!\S)(?:and|aur|ebong|আর|ও|এবং|और)(?!\S)", normalized)
    return bool(conjunction and len(groups_in(normalized, GROCERIES)) > 1)


def match_products(text, products):
    text = name_key(text)
    if not text:
        return []
    # A typed catalog name takes priority over another product's alias.
    exact = [product for product in products if name_key(product["name"]) == text]
    if exact:
        return exact

    mentioned = groups_in(text, GROCERIES)
    varieties = groups_in(text, VARIETIES)
    literal = []
    related = []
    for product in products:
        terms = terms_for(product)
        item_text = " ".join(terms)
        if varieties - groups_in(item_text, VARIETIES):
            continue
        for term in terms:
            if term:
                for hit in re.finditer(r"(?<!\S)" + re.escape(term) + r"(?!\S)", text):
                    literal.append((hit.start(), hit.end(), product["id"]))
        if mentioned & groups_in(item_text, GROCERIES):
            related.append(product["id"])

    # Ignore shorter names embedded inside more specific mentions, such as Dal within Toor Dal.
    ids = {item_id for start, end, item_id in literal if not any(
        other_start <= start and end <= other_end and (other_start, other_end) != (start, end)
        for other_start, other_end, _ in literal
    )}
    if not ids or len(mentioned) > 1:
        ids.update(related)
    return [product for product in products if product["id"] in ids]


def speech_terms(names):
    terms = []
    seen = set()
    for raw in names[:40]:
        name = raw.strip()
        key = name_key(name)
        if not key or key in seen or len(name) > 64 or re.search(r"[<>\r\n]", name):
            continue
        terms.append(name)
        seen.add(key)
        if len(terms) == 20:
            break
    return terms
