export const languages = [
  ["en","English","English","en-IN"],
  ["as","Assamese","অসমীয়া","as-IN"],
  ["bn","Bengali","বাংলা","bn-IN"],
  ["brx","Bodo","बर’","brx-IN"],
  ["doi","Dogri","डोगरी","doi-IN"],
  ["gu","Gujarati","ગુજરાતી","gu-IN"],
  ["hi","Hindi","हिन्दी","hi-IN"],
  ["kn","Kannada","ಕನ್ನಡ","kn-IN"],
  ["ks","Kashmiri","کٲشُر","ks-IN"],
  ["kok","Konkani","कोंकणी","kok-IN"],
  ["mai","Maithili","मैथिली","mai-IN"],
  ["ml","Malayalam","മലയാളം","ml-IN"],
  ["mni","Manipuri","ꯃꯤꯇꯩ ꯂꯣꯟ","mni-IN"],
  ["mr","Marathi","मराठी","mr-IN"],
  ["ne","Nepali","नेपाली","ne-IN"],
  ["od","Odia","ଓଡ଼ିଆ","or-IN"],
  ["pa","Punjabi","ਪੰਜਾਬੀ","pa-IN"],
  ["sa","Sanskrit","संस्कृतम्","sa-IN"],
  ["sat","Santali","ᱥᱟᱱᱛᱟᱲᱤ","sat-IN"],
  ["sd","Sindhi","سنڌي","sd-IN"],
  ["ta","Tamil","தமிழ்","ta-IN"],
  ["te","Telugu","తెలుగు","te-IN"],
  ["ur","Urdu","اُردُو","ur-IN"],
] as const;

export const dictionaries = {
  en: { overview:"Overview", sales:"Transactions", stock:"Inventory", money:"Credit ledger", insights:"Business insights", settings:"Settings",
    workspace:"WORKSPACE", intelligence:"INTELLIGENCE", system:"SYSTEM", demo:"Demo workspace", live:"Live workspace",
    newEntry:"New entry", greeting:"Your shop at a glance", subtitle:"Track sales, stock, and cash flow in one place.",
    speak:"Start speaking", hero:"Run your shop with your voice.", heroDetail:"Record a sale, check stock, or see what you can afford. Just say it in your language.",
    heroLabel:"VOICE ASSISTANT", sell:"Record a sale", check:"Check rice stock", checkStock:"Check stock", forecast:"Will I run short of cash?",
    salesToday:"Sales today", cash:"Available funds", profit:"Estimated profit", credit:"Customer credit",
    trend:"Sales activity", trendDetail:"Revenue and estimated profit over time", health:"Business health", healthDetail:"Stock and cash flow alerts",
    activity:"Recent transactions", language:"Portal language", voice:"Voice assistant", input:"Speak or type a business command…",
    listen:"Listening…", processing:"Processing…", stop:"Stop recording", close:"Close", confirm:"Confirm and save", cancel:"Cancel", signIn:"Sign in" },
  bn: { overview:"সারসংক্ষেপ", sales:"লেনদেন", stock:"মজুত", money:"বাকির খাতা", insights:"ব্যবসার বিশ্লেষণ", settings:"সেটিংস",
    workspace:"ব্যবসা", intelligence:"বিশ্লেষণ", system:"সেটিংস", demo:"নমুনা দোকান", live:"সক্রিয় দোকান",
    newEntry:"নতুন হিসাব", greeting:"এক নজরে আপনার দোকান", subtitle:"বিক্রি, মজুত ও নগদ প্রবাহ এক জায়গায় দেখুন।",
    speak:"কথা বলা শুরু করুন", hero:"কথা বলেই দোকান চালান।", heroDetail:"বিক্রি লিখুন, মজুত দেখুন বা নতুন কেনাকাটার পরিকল্পনা করুন। নিজের ভাষায় বলুন।",
    heroLabel:"ভয়েস সহকারী", sell:"বিক্রি লিখুন", check:"চালের মজুত দেখুন", checkStock:"মজুত দেখুন", forecast:"নগদ টাকার ঘাটতি হবে?",
    salesToday:"আজকের বিক্রি", cash:"উপলব্ধ টাকা", profit:"আনুমানিক লাভ", credit:"গ্রাহকের বাকি",
    trend:"বিক্রির হিসাব", trendDetail:"সময়ের সঙ্গে বিক্রি ও আনুমানিক লাভ", health:"ব্যবসার অবস্থা", healthDetail:"মজুত ও নগদ প্রবাহের সতর্কতা",
    activity:"সাম্প্রতিক লেনদেন", language:"কথার ভাষা", voice:"ভয়েস সহকারী", input:"বলুন বা ব্যবসার নির্দেশ লিখুন…",
    listen:"শুনছি…", processing:"প্রক্রিয়া চলছে…", stop:"রেকর্ডিং বন্ধ করুন", close:"বন্ধ করুন", confirm:"নিশ্চিত করে সংরক্ষণ করুন", cancel:"বাতিল", signIn:"সাইন ইন" },
  hi: { overview:"सारांश", sales:"लेनदेन", stock:"स्टॉक", money:"उधार खाता", insights:"व्यापार विश्लेषण", settings:"सेटिंग्स",
    workspace:"कार्यक्षेत्र", intelligence:"विश्लेषण", system:"सेटिंग्स", demo:"डेमो दुकान", live:"सक्रिय दुकान",
    newEntry:"नई एंट्री", greeting:"एक नज़र में आपकी दुकान", subtitle:"बिक्री, स्टॉक और नकदी की जानकारी एक जगह।",
    speak:"बोलना शुरू करें", hero:"बोलकर अपनी दुकान चलाएँ।", heroDetail:"बिक्री दर्ज करें, स्टॉक देखें या खरीदारी की योजना बनाएँ। अपनी भाषा में बोलें।",
    heroLabel:"वॉइस असिस्टेंट", sell:"बिक्री दर्ज करें", check:"चावल का स्टॉक देखें", checkStock:"स्टॉक देखें", forecast:"क्या नकदी की कमी होगी?",
    salesToday:"आज की बिक्री", cash:"उपलब्ध राशि", profit:"अनुमानित मुनाफा", credit:"ग्राहक का उधार",
    trend:"बिक्री का रुझान", trendDetail:"बिक्री और अनुमानित मुनाफे का रुझान", health:"व्यापार की स्थिति", healthDetail:"स्टॉक और नकदी के अलर्ट",
    activity:"हाल के लेनदेन", language:"बोलने की भाषा", voice:"वॉइस असिस्टेंट", input:"बोलें या व्यापार का निर्देश लिखें…",
    listen:"सुन रहे हैं…", processing:"प्रोसेस हो रहा है…", stop:"रिकॉर्डिंग बंद करें", close:"बंद करें", confirm:"पुष्टि करके सेव करें", cancel:"रद्द करें", signIn:"साइन इन" },
};

export type Dictionary = typeof dictionaries.en;

export const examples = {
  en: ["Sold 10 kg of rice at ₹50 per kg", "How much rice is in stock?", "Will I have a cash shortage next week?"],
  bn: ["আজ দশ কেজি চাল বিক্রি করেছি, প্রতি কেজি পঞ্চাশ টাকা।","কত চাল মজুতে আছে?","আগামী সপ্তাহে নগদ টাকার ঘাটতি হবে?"],
  hi: ["दस किलो चावल पचास रुपये प्रति किलो बेचा।","चावल का स्टॉक कितना है?","अगले सप्ताह नकदी की कमी होगी?"],
};

export function speechLocale(code: string) {
  return languages.find(([id]) => id === code)?.[3] ?? "en-IN";
}


