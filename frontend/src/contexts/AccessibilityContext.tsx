import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type IndianLanguageCode =
  | "en"
  | "hi"
  | "ta"
  | "te"
  | "kn"
  | "ml"
  | "bn"
  | "mr"
  | "gu"
  | "pa"
  | "or"
  | "ur"
  | "as";

export interface IndianLanguageOption {
  code: IndianLanguageCode;
  name: string;
  nativeName: string;
  speechLocale: string;
  dir?: "ltr" | "rtl";
}

export const INDIAN_LANGUAGES: IndianLanguageOption[] = [
  { code: "en", name: "English", nativeName: "English", speechLocale: "en-IN", dir: "ltr" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", speechLocale: "hi-IN", dir: "ltr" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", speechLocale: "ta-IN", dir: "ltr" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", speechLocale: "te-IN", dir: "ltr" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", speechLocale: "kn-IN", dir: "ltr" },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", speechLocale: "ml-IN", dir: "ltr" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", speechLocale: "bn-IN", dir: "ltr" },
  { code: "mr", name: "Marathi", nativeName: "मराठी", speechLocale: "mr-IN", dir: "ltr" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", speechLocale: "gu-IN", dir: "ltr" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", speechLocale: "pa-IN", dir: "ltr" },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", speechLocale: "or-IN", dir: "ltr" },
  { code: "ur", name: "Urdu", nativeName: "اردو", speechLocale: "ur-IN", dir: "rtl" },
  { code: "as", name: "Assamese", nativeName: "অসমীয়া", speechLocale: "as-IN", dir: "ltr" },
];

export type FontScale = "normal" | "large" | "xl";

export interface AccessibilitySettings {
  language: IndianLanguageCode;
  fontScale: FontScale;
  highContrast: boolean;
  reducedMotion: boolean;
  readableSpacing: boolean;
}

const DEFAULT_SETTINGS: AccessibilitySettings = {
  language: "en",
  fontScale: "normal",
  highContrast: false,
  reducedMotion: false,
  readableSpacing: false,
};

const STORAGE_KEY = "zeroout_accessibility_v1";

type TranslationKey =
  | "nav.commandCentre"
  | "nav.inventory"
  | "nav.stockout"
  | "nav.expiry"
  | "nav.transfers"
  | "nav.procurement"
  | "nav.receiving"
  | "nav.import"
  | "nav.network"
  | "nav.map"
  | "nav.coldChain"
  | "nav.sustainability"
  | "nav.assistant"
  | "nav.simulator"
  | "nav.facilities"
  | "nav.settings"
  | "nav.group.operations"
  | "nav.group.network"
  | "nav.group.insights"
  | "brand.tagline"
  | "header.goHome"
  | "header.accessibility"
  | "auth.signOut"
  | "a11y.title"
  | "a11y.language"
  | "a11y.textSize"
  | "a11y.highContrast"
  | "a11y.reducedMotion"
  | "a11y.readableSpacing"
  | "a11y.reset"
  | "assistant.title"
  | "assistant.subtitle"
  | "assistant.placeholder"
  | "assistant.openChat"
  | "assistant.closeChat"
  | "assistant.fullView"
  | "assistant.ask"
  | "assistant.speak"
  | "assistant.stopSpeak"
  | "assistant.voiceInput"
  | "assistant.listening";

const TRANSLATIONS: Record<IndianLanguageCode, Partial<Record<TranslationKey, string>>> = {
  en: {
    "nav.commandCentre": "Command Centre",
    "nav.inventory": "Multi-Facility Inventory",
    "nav.stockout": "Stockout Intelligence",
    "nav.expiry": "Expiry & FEFO",
    "nav.transfers": "Smart Redistribution",
    "nav.procurement": "Procurement Plan",
    "nav.receiving": "Dock Receiving (GS1)",
    "nav.import": "Import & NLEM Master",
    "nav.network": "Network Intelligence",
    "nav.map": "Facility Network Map",
    "nav.coldChain": "Cold-Chain Monitor",
    "nav.sustainability": "Sustainability Impact",
    "nav.assistant": "Decision Briefing",
    "nav.simulator": "What-If Simulator",
    "nav.facilities": "Facilities",
    "nav.settings": "Settings & Users",
    "nav.group.operations": "Inventory & Operations",
    "nav.group.network": "Network Management",
    "nav.group.insights": "Insights & Planning",
    "brand.tagline": "Clinical Supply Intelligence",
    "header.goHome": "Go to Home",
    "header.accessibility": "Language & Accessibility",
    "auth.signOut": "Sign Out",
    "a11y.title": "Language & Accessibility",
    "a11y.language": "Display & AI Language",
    "a11y.textSize": "Text Size",
    "a11y.highContrast": "High Contrast Mode",
    "a11y.reducedMotion": "Reduce Motion",
    "a11y.readableSpacing": "Readable Line Spacing",
    "a11y.reset": "Reset Defaults",
    "assistant.title": "AI Decision Briefing Assistant",
    "assistant.subtitle": "Ask grounded supply-chain questions in any major Indian language.",
    "assistant.placeholder": "Ask about stockouts, expiry, transfers, or POs...",
    "assistant.openChat": "Open AI Assistant",
    "assistant.closeChat": "Close AI Assistant",
    "assistant.fullView": "Full View",
    "assistant.ask": "Ask",
    "assistant.speak": "Read Aloud",
    "assistant.stopSpeak": "Stop Reading",
    "assistant.voiceInput": "Voice Input",
    "assistant.listening": "Listening...",
  },
  hi: {
    "nav.commandCentre": "कमांड सेंटर",
    "nav.inventory": "बहु-सुविधा इन्वेंट्री",
    "nav.stockout": "स्टॉकआउट इंटेलिजेंस",
    "nav.expiry": "समाप्ति और FEFO",
    "nav.transfers": "स्मार्ट पुनर्वितरण",
    "nav.procurement": "खरीद योजना",
    "nav.receiving": "डॉक रिसीविंग (GS1)",
    "nav.import": "आयात और NLEM मास्टर",
    "nav.network": "नेटवर्क इंटेलिजेंस",
    "nav.map": "सुविधा नेटवर्क मानचित्र",
    "nav.coldChain": "कोल्ड-चेन मॉनिटर",
    "nav.sustainability": "स्थिरता प्रभाव",
    "nav.assistant": "निर्णय ब्रीफिंग",
    "nav.simulator": "व्हाट-इफ सिम्युलेटर",
    "nav.facilities": "सुविधाएं",
    "nav.settings": "सेटिंग्स और उपयोगकर्ता",
    "nav.group.operations": "इन्वेंट्री और संचालन",
    "nav.group.network": "नेटवर्क प्रबंधन",
    "nav.group.insights": "अंतर्दृष्टि और योजना",
    "brand.tagline": "क्लिनिकल सप्लाई इंटेलिजेंस",
    "header.goHome": "होम पर जाएं",
    "header.accessibility": "भाषा और सुगम्यता",
    "auth.signOut": "साइन आउट",
    "a11y.title": "भाषा और सुगम्यता",
    "a11y.language": "प्रदर्शन और AI भाषा",
    "a11y.textSize": "फ़ॉन्ट आकार",
    "a11y.highContrast": "उच्च कंट्रास्ट मोड",
    "a11y.reducedMotion": "गति कम करें",
    "a11y.readableSpacing": "पठनीय पंक्ति अंतराल",
    "a11y.reset": "रीसेट करें",
    "assistant.title": "AI निर्णय ब्रीफिंग सहायक",
    "assistant.subtitle": "किसी भी प्रमुख भारतीय भाषा में सप्लाई-चेन प्रश्न पूछें।",
    "assistant.placeholder": "स्टॉकआउट, समाप्ति, ट्रांसफर या खरीद के बारे में पूछें...",
    "assistant.openChat": "AI सहायक खोलें",
    "assistant.closeChat": "AI सहायक बंद करें",
    "assistant.fullView": "पूर्ण दृश्य",
    "assistant.ask": "पूछें",
    "assistant.speak": "सुनें",
    "assistant.stopSpeak": "रोकें",
    "assistant.voiceInput": "आवाज़ से लिखें",
    "assistant.listening": "सुन रहा है...",
  },
  ta: {
    "nav.commandCentre": "கட்டளை மையம்",
    "nav.inventory": "பல்-மைய சரக்கு",
    "nav.stockout": "கையிருப்பு பற்றாக்குறை",
    "nav.expiry": "காலாவதி & FEFO",
    "nav.transfers": "ஸ்மார்ட் பகிர்வு",
    "nav.procurement": "கொள்முதல் திட்டம்",
    "nav.receiving": "டாக் பெறுதல் (GS1)",
    "nav.import": "இறக்குமதி & NLEM",
    "nav.network": "நெட்வொர்க் நுண்ணறிவு",
    "nav.map": "மைய வரைபடம்",
    "nav.coldChain": "குளிர்பதன கண்காணிப்பு",
    "nav.sustainability": "நிலைத்தன்மை தாக்கம்",
    "nav.assistant": "முடிவு விளக்கம்",
    "nav.simulator": "சிமுலேட்டர்",
    "nav.facilities": "மையங்கள்",
    "nav.settings": "அமைப்புகள்",
    "nav.group.operations": "சரக்கு & செயல்பாடுகள்",
    "nav.group.network": "நெட்வொர்க் மேலாண்மை",
    "nav.group.insights": "நுண்ணறிவு & திட்டமிடல்",
    "brand.tagline": "மருத்துவ விநியோக நுண்ணறிவு",
    "header.goHome": "முகப்பு",
    "header.accessibility": "மொழி & அணுகல்தன்மை",
    "auth.signOut": "வெளியேறு",
    "a11y.title": "மொழி & அணுகல்தன்மை",
    "a11y.language": "காட்சி & AI மொழி",
    "a11y.textSize": "எழுத்து அளவு",
    "a11y.highContrast": "அதிக மாறுபாடு",
    "a11y.reducedMotion": "அசைவைக் குறை",
    "a11y.readableSpacing": "தெளிவான இடைவெளி",
    "a11y.reset": "மீட்டமை",
    "assistant.title": "AI முடிவு உதவியாளர்",
    "assistant.subtitle": "முக்கிய இந்திய மொழிகளில் கேள்விகள் கேட்கவும்.",
    "assistant.ask": "கேள்",
    "assistant.speak": "வாசிக்கவும்",
    "assistant.stopSpeak": "நிறுத்து",
    "assistant.voiceInput": "குரல் உள்ளீடு",
    "assistant.listening": "கேட்கிறது...",
  },
  te: {
    "nav.commandCentre": "కమాండ్ సెంటర్",
    "nav.inventory": "బహుళ-కేంద్ర నిల్వ",
    "nav.stockout": "కొరత నిఘా",
    "nav.expiry": "గడువు & FEFO",
    "nav.transfers": "స్మార్ట్ పంపిణీ",
    "nav.procurement": "కొనుగోలు ప్రణాళిక",
    "nav.receiving": "డాక్ రిసీవింగ్ (GS1)",
    "nav.import": "దిగుమతి & NLEM",
    "nav.network": "నెట్‌వర్క్ నిఘా",
    "nav.map": "కేంద్రాల మ్యాప్",
    "nav.coldChain": "కోల్డ్-చైన్ మానిటర్",
    "nav.sustainability": "స్థిరత్వ ప్రభావం",
    "nav.assistant": "నిర్ణయ నివేదిక",
    "nav.simulator": "సిమ్యులేటర్",
    "nav.facilities": "కేంద్రాలు",
    "nav.settings": "సెట్టింగ్‌లు",
    "nav.group.operations": "నిల్వ & కార్యకలాపాలు",
    "nav.group.network": "నెట్‌వర్క్ నిర్వహణ",
    "nav.group.insights": "విశ్లేషణ & ప్రణాళిక",
    "brand.tagline": "క్లినికల్ సప్లై ఇంటెలిజెన్స్",
    "header.goHome": "హోమ్‌కు వెళ్ళండి",
    "header.accessibility": "భాష & ప్రాప్యత",
    "auth.signOut": "సైన్ అవుట్",
    "a11y.title": "భాష & ప్రాప్యత",
    "a11y.language": "ప్రదర్శన & AI భాష",
    "a11y.textSize": "అక్షర పరిమాణం",
    "a11y.highContrast": "అధిక కాంట్రాస్ట్",
    "a11y.reducedMotion": "కదలికను తగ్గించండి",
    "a11y.readableSpacing": "చదవగల అంతరం",
    "a11y.reset": "రీసెట్",
    "assistant.title": "AI నిర్ణయ సహాయకుడు",
    "assistant.subtitle": "ప్రధాన భారతీయ భాషల్లో ప్రశ్నలు అడగండి.",
    "assistant.ask": "అడగండి",
    "assistant.speak": "వినండి",
    "assistant.stopSpeak": "ఆపండి",
    "assistant.voiceInput": "వాయిస్ ఇన్‌పుట్",
    "assistant.listening": "వింటోంది...",
  },
  kn: {
    "nav.commandCentre": "ಕಮಾಂಡ್ ಸೆಂಟರ್",
    "nav.inventory": "ಬಹು-ಕೇಂದ್ರ ದಾಸ್ತಾನು",
    "nav.stockout": "ಕೊರತೆ ಮುನ್ಸೂಚನೆ",
    "nav.expiry": "ಅವಧಿ & FEFO",
    "nav.transfers": "ಸ್ಮಾರ್ಟ್ ಹಂಚಿಕೆ",
    "nav.procurement": "ಖರೀದಿ ಯೋಜನೆ",
    "nav.receiving": "ಡಾಕ್ ಸ್ವೀಕೃತಿ (GS1)",
    "nav.import": "ಆಮದು & NLEM",
    "nav.network": "ನೆಟ್‌ವರ್ಕ್ ಬುದ್ಧಿಮತ್ತೆ",
    "nav.map": "ಕೇಂದ್ರಗಳ ನಕ್ಷೆ",
    "nav.coldChain": "ಕೋಲ್ಡ್-ಚೈನ್ ಮಾನಿಟರ್",
    "nav.sustainability": "ಸುಸ್ಥಿರತೆ ಪ್ರಭಾವ",
    "nav.assistant": "ನಿರ್ಣಯ ವಿವರಣೆ",
    "nav.simulator": "ಸಿಮ್ಯುಲೇಟರ್",
    "nav.facilities": "ಕೇಂದ್ರಗಳು",
    "nav.settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "nav.group.operations": "ದಾಸ್ತಾನು ಮತ್ತು ಕಾರ್ಯಾಚರಣೆ",
    "nav.group.network": "ನೆಟ್‌ವರ್ಕ್ ನಿರ್ವಹಣೆ",
    "nav.group.insights": "ಒಳನೋಟ ಮತ್ತು ಯೋಜನೆ",
    "brand.tagline": "ಕ್ಲಿನಿಕಲ್ ಸಪ್ಲೈ ಇಂಟೆಲಿಜೆನ್ಸ್",
    "header.goHome": "ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ",
    "header.accessibility": "ಭಾಷೆ ಮತ್ತು ಪ್ರವೇಶ",
    "auth.signOut": "ಸೈನ್ ಔಟ್",
    "a11y.title": "ಭಾಷೆ ಮತ್ತು ಪ್ರವೇಶ",
    "a11y.language": "ಪ್ರದರ್ಶನ ಮತ್ತು AI ಭಾಷೆ",
    "a11y.textSize": "ಪಠ್ಯ ಗಾತ್ರ",
    "a11y.highContrast": "ಹೆಚ್ಚಿನ ಕಾಂಟ್ರಾಸ್ಟ್",
    "a11y.reducedMotion": "ಚಲನೆ ಕಡಿಮೆ ಮಾಡಿ",
    "a11y.readableSpacing": "ಓದಲು ಸುಲಭ ಅಂತರ",
    "a11y.reset": "ಮರುಹೊಂದಿಸಿ",
    "assistant.title": "AI ನಿರ್ಣಯ ಸಹಾಯಕ",
    "assistant.subtitle": "ಪ್ರಮುಖ ಭಾರತೀಯ ಭಾಷೆಗಳಲ್ಲಿ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಿ.",
    "assistant.ask": "ಕೇಳಿ",
    "assistant.speak": "ಓದಿ ಕೇಳಿಸಿ",
    "assistant.stopSpeak": "ನಿಲ್ಲಿಸಿ",
    "assistant.voiceInput": "ಧ್ವನಿ ಇನ್‌ಪುಟ್",
    "assistant.listening": "ಕೇಳುತ್ತಿದೆ...",
  },
  ml: {
    "nav.commandCentre": "കമാൻഡ് സെന്റർ",
    "nav.inventory": "മൾട്ടി-ഫെസിലിറ്റി ശേഖരം",
    "nav.stockout": "ക്ഷാമ മുന്നറിയിപ്പ്",
    "nav.expiry": "കാലാവധി & FEFO",
    "nav.transfers": "സ്മാർട്ട് വിതരണം",
    "nav.procurement": "സംഭരണ പദ്ധതി",
    "nav.receiving": "ഡോക്ക് സ്വീകരണം (GS1)",
    "nav.import": "ഇറക്കുമതി & NLEM",
    "nav.network": "നെറ്റ്‌വർക്ക് ഇന്റലിജൻസ്",
    "nav.map": "കേന്ദ്രങ്ങളുടെ ഭൂപടം",
    "nav.coldChain": "കോൾഡ്-ചെയിൻ മോണിറ്റർ",
    "nav.sustainability": "സുസ്ഥിരതാ പ്രഭാവം",
    "nav.assistant": "തീരുമാന സഹായി",
    "nav.simulator": "സിമുലേറ്റർ",
    "nav.facilities": "കേന്ദ്രങ്ങൾ",
    "nav.settings": "ക്രമീകരണങ്ങൾ",
    "nav.group.operations": "ശേഖരവും പ്രവർത്തനവും",
    "nav.group.network": "നെറ്റ്‌വർക്ക് മാനേജ്‌മെന്റ്",
    "nav.group.insights": "വിശകലനവും ആസൂത്രണവും",
    "brand.tagline": "ക്ലിനിക്കൽ സപ്ലൈ ഇന്റലിജൻസ്",
    "header.goHome": "ഹോമിലേക്ക് പോകുക",
    "header.accessibility": "ഭാഷയും പ്രവേശനക്ഷമതയും",
    "auth.signOut": "സൈൻ ഔട്ട്",
    "a11y.title": "ഭാഷയും പ്രവേശനക്ഷമതയും",
    "a11y.language": "ഡിസ്പ്ലേ & AI ഭാഷ",
    "a11y.textSize": "അക്ഷര വലിപ്പം",
    "a11y.highContrast": "ഹൈ കോൺട്രാസ്റ്റ്",
    "a11y.reducedMotion": "ചലനം കുറയ്ക്കുക",
    "a11y.readableSpacing": "വായനാ സൗകര്യ അകലം",
    "a11y.reset": "പുനഃസജ്ജമാക്കുക",
    "assistant.title": "AI തീരുമാന സഹായി",
    "assistant.subtitle": "പ്രധാന ഇന്ത്യൻ ഭാഷകളിൽ ചോദ്യങ്ങൾ ചോദിക്കുക.",
    "assistant.ask": "ചോദിക്കുക",
    "assistant.speak": "വായിക്കുക",
    "assistant.stopSpeak": "നിർത്തുക",
    "assistant.voiceInput": "ശബ്ദ ഇൻപുട്ട്",
    "assistant.listening": "കേൾക്കുന്നു...",
  },
  bn: {
    "nav.commandCentre": "কমান্ড সেন্টার",
    "nav.inventory": "মাল্টি-ফ্যাসিলিটি ইনভেন্টরি",
    "nav.stockout": "স্টকআউট ইন্টেলিজেন্স",
    "nav.expiry": "মেয়াদ ও FEFO",
    "nav.transfers": "স্মার্ট পুনর্বণ্টন",
    "nav.procurement": "ক্রয় পরিকল্পনা",
    "nav.receiving": "ডক রিসিভিং (GS1)",
    "nav.import": "আমদানি ও NLEM",
    "nav.network": "নেটওয়ার্ক ইন্টেলিজেন্স",
    "nav.map": "ফ্যাসিলিটি মানচিত্র",
    "nav.coldChain": "কোল্ড-চেইন মনিটর",
    "nav.sustainability": "টেকসই প্রভাব",
    "nav.assistant": "সিদ্ধান্ত ব্রিফিং",
    "nav.simulator": "হোয়াট-ইফ সিমুলেটর",
    "nav.facilities": "ফ্যাসিলিটি সমূহ",
    "nav.settings": "সেটিংস ও ব্যবহারকারী",
    "nav.group.operations": "ইনভেন্টরি ও পরিচালনা",
    "nav.group.network": "নেটওয়ার্ক ব্যবস্থাপনা",
    "nav.group.insights": "বিশ্লেষণ ও পরিকল্পনা",
    "brand.tagline": "ক্লিনিক্যাল সাপ্লাই ইন্টেলিজেন্স",
    "header.goHome": "হোমে যান",
    "header.accessibility": "ভাষা ও অ্যাক্সেসিবিলিটি",
    "auth.signOut": "সাইন আউট",
    "a11y.title": "ভাষা ও অ্যাক্সেসিবিলিটি",
    "a11y.language": "প্রদর্শন ও AI ভাষা",
    "a11y.textSize": "লেখার আকার",
    "a11y.highContrast": "উচ্চ কনট্রাস্ট",
    "a11y.reducedMotion": "গতি কমান",
    "a11y.readableSpacing": "পঠনযোগ্য লাইন ব্যবধান",
    "a11y.reset": "রিসেট",
    "assistant.title": "AI সিদ্ধান্ত ব্রিফিং সহায়ক",
    "assistant.subtitle": "যেকোনো প্রধান ভারতীয় ভাষায় প্রশ্ন জিজ্ঞাসা করুন।",
    "assistant.ask": "জিজ্ঞাসা করুন",
    "assistant.speak": "শুনুন",
    "assistant.stopSpeak": "থামান",
    "assistant.voiceInput": "ভয়েস ইনপুট",
    "assistant.listening": "শুনছে...",
  },
  mr: {
    "nav.commandCentre": "कमांड सेंटर",
    "nav.inventory": "बहु-सुविधा इन्व्हेंटरी",
    "nav.stockout": "स्टॉकआउट बुद्धिमत्ता",
    "nav.expiry": "मुदत व FEFO",
    "nav.transfers": "स्मार्ट पुनर्वितरण",
    "nav.procurement": "खरेदी योजना",
    "nav.receiving": "डॉक रिसीव्हिंग (GS1)",
    "nav.import": "आयात व NLEM",
    "nav.network": "नेटवर्क बुद्धिमत्ता",
    "nav.map": "सुविधा नकाशा",
    "nav.coldChain": "कोल्ड-चेन मॉनिटर",
    "nav.sustainability": "शाश्वतता प्रभाव",
    "nav.assistant": "निर्णय ब्रीफिंग",
    "nav.simulator": "सिम्युलेटर",
    "nav.facilities": "सुविधा केंद्रे",
    "nav.settings": "सेटिंग्ज",
    "nav.group.operations": "इन्व्हेंटरी आणि कामकाज",
    "nav.group.network": "नेटवर्क व्यवस्थापन",
    "nav.group.insights": "अंतर्दृष्टी आणि नियोजन",
    "brand.tagline": "क्लिनिकल सप्लाय इंटेलिजन्स",
    "header.goHome": "होमवर जा",
    "header.accessibility": "भाषा आणि सुलभता",
    "auth.signOut": "साइन आउट",
    "a11y.title": "भाषा आणि सुलभता",
    "a11y.language": "प्रदर्शन आणि AI भाषा",
    "a11y.textSize": "मजकूर आकार",
    "a11y.highContrast": "उच्च कॉन्ट्रास्ट",
    "a11y.reducedMotion": "हालचाल कमी करा",
    "a11y.readableSpacing": "वाचनीय अंतर",
    "a11y.reset": "रीसेट",
    "assistant.title": "AI निर्णय ब्रीफिंग सहाय्यक",
    "assistant.subtitle": "कोणत्याही प्रमुख भारतीय भाषेत प्रश्न विचारा.",
    "assistant.ask": "विचारा",
    "assistant.speak": "ऐका",
    "assistant.stopSpeak": "थांबवा",
    "assistant.voiceInput": "व्हॉइस इनपुट",
    "assistant.listening": "ऐकत आहे...",
  },
  gu: {
    "nav.commandCentre": "કમાન્ડ સેન્ટર",
    "nav.inventory": "મલ્ટી-ફેસિલિટી ઇન્વેન્ટરી",
    "nav.stockout": "સ્ટોકઆઉટ ઇન્ટેલિજન્સ",
    "nav.expiry": "એક્સપાયરી અને FEFO",
    "nav.transfers": "સ્માર્ટ વિતરણ",
    "nav.procurement": "ખરીદી યોજના",
    "nav.receiving": "ડોક રિસીવિંગ (GS1)",
    "nav.import": "આયાત અને NLEM",
    "nav.network": "નેટવર્ક ઇન્ટેલિજન્સ",
    "nav.map": "સુવિધા નકશો",
    "nav.coldChain": "કોલ્ડ-ચેઇન મોનિટર",
    "nav.sustainability": "ટકાઉપણું અસર",
    "nav.assistant": "નિર્ણય બ્રીફિંગ",
    "nav.simulator": "સિમ્યુલેટર",
    "nav.facilities": "કેન્દ્રો",
    "nav.settings": "સેટિંગ્સ",
    "nav.group.operations": "ઇન્વેન્ટરી અને કામગીરી",
    "nav.group.network": "નેટવર્ક સંચાલન",
    "nav.group.insights": "વિશ્લેષણ અને આયોજન",
    "brand.tagline": "ક્લિનિકલ સપ્લાય ઇન્ટેલિજન્સ",
    "header.goHome": "હોમ પર જાઓ",
    "header.accessibility": "ભાષા અને સુલભતા",
    "auth.signOut": "સાઇન આઉટ",
    "a11y.title": "ભાષા અને સુલભતા",
    "a11y.language": "ડિસ્પ્લે અને AI ભાષા",
    "a11y.textSize": "અક્ષરનું કદ",
    "a11y.highContrast": "હાઇ કોન્ટ્રાસ્ટ",
    "a11y.reducedMotion": "ગતિ ઘટાડો",
    "a11y.readableSpacing": "વાંચી શકાય તેવું અંતર",
    "a11y.reset": "રીસેટ",
    "assistant.title": "AI નિર્ણય સહાયક",
    "assistant.subtitle": "કોઈપણ મુખ્ય ભારતીય ભાષામાં પ્રશ્નો પૂછો.",
    "assistant.ask": "પૂછો",
    "assistant.speak": "સાંભળો",
    "assistant.stopSpeak": "રોકો",
    "assistant.voiceInput": "વૉઇસ ઇનપુટ",
    "assistant.listening": "સાંભળી રહ્યું છે...",
  },
  pa: {
    "nav.commandCentre": "ਕਮਾਂਡ ਸੈਂਟਰ",
    "nav.inventory": "ਮਲਟੀ-ਫੈਸਿਲਿਟੀ ਸਟਾਕ",
    "nav.stockout": "ਸਟਾਕਆਊਟ ਇੰਟੈਲੀਜੈਂਸ",
    "nav.expiry": "ਮਿਆਦ ਅਤੇ FEFO",
    "nav.transfers": "ਸਮਾਰਟ ਵੰਡ",
    "nav.procurement": "ਖਰੀਦ ਯੋਜਨਾ",
    "nav.receiving": "ਡੌਕ ਪ੍ਰਾਪਤੀ (GS1)",
    "nav.import": "ਆਯਾਤ ਅਤੇ NLEM",
    "nav.network": "ਨੈੱਟਵਰਕ ਇੰਟੈਲੀਜੈਂਸ",
    "nav.map": "ਸਹੂਲਤ ਨਕਸ਼ਾ",
    "nav.coldChain": "ਕੋਲਡ-ਚੇਨ ਮਾਨੀਟਰ",
    "nav.sustainability": "ਟਿਕਾਊ ਪ੍ਰਭਾਵ",
    "nav.assistant": "ਫੈਸਲਾ ਬ੍ਰੀਫਿੰਗ",
    "nav.simulator": "ਸਿਮੂਲੇਟਰ",
    "nav.facilities": "ਸਹੂਲਤਾਂ",
    "nav.settings": "ਸੈਟਿੰਗਾਂ",
    "nav.group.operations": "ਸਟਾਕ ਅਤੇ ਕਾਰਵਾਈ",
    "nav.group.network": "ਨੈੱਟਵਰਕ ਪ੍ਰਬੰਧਨ",
    "nav.group.insights": "ਵਿਸ਼ਲੇਸ਼ਣ ਅਤੇ ਯੋਜਨਾ",
    "brand.tagline": "ਕਲੀਨਿਕਲ ਸਪਲਾਈ ਇੰਟੈਲੀਜੈਂਸ",
    "header.goHome": "ਹੋਮ ਤੇ ਜਾਓ",
    "header.accessibility": "ਭਾਸ਼ਾ ਅਤੇ ਪਹੁੰਚ",
    "auth.signOut": "ਸਾਈਨ ਆਊਟ",
    "a11y.title": "ਭਾਸ਼ਾ ਅਤੇ ਪਹੁੰਚ",
    "a11y.language": "ਡਿਸਪਲੇਅ ਅਤੇ AI ਭਾਸ਼ਾ",
    "a11y.textSize": "ਅੱਖਰ ਆਕਾਰ",
    "a11y.highContrast": "ਉੱਚ ਕੰਟਰਾਸਟ",
    "a11y.reducedMotion": "ਗਤੀ ਘਟਾਓ",
    "a11y.readableSpacing": "ਪੜ੍ਹਨਯੋਗ ਦੂਰੀ",
    "a11y.reset": "ਰੀਸੈਟ",
    "assistant.title": "AI ਫੈਸਲਾ ਸਹਾਇਕ",
    "assistant.subtitle": "ਕਿਸੇ ਵੀ ਮੁੱਖ ਭਾਰਤੀ ਭਾਸ਼ਾ ਵਿੱਚ ਸਵਾਲ ਪੁੱਛੋ।",
    "assistant.ask": "ਪੁੱਛੋ",
    "assistant.speak": "ਸੁਣੋ",
    "assistant.stopSpeak": "ਰੋਕੋ",
    "assistant.voiceInput": "ਵੌਇਸ ਇਨਪੁਟ",
    "assistant.listening": "ਸੁਣ ਰਿਹਾ ਹੈ...",
  },
  or: {
    "nav.commandCentre": "କମାଣ୍ଡ ସେଣ୍ଟର",
    "nav.inventory": "ମଲ୍ଟି-ଫେସିଲିଟି ଇନଭେଣ୍ଟୋରୀ",
    "nav.stockout": "ଷ୍ଟକ୍ଆଉଟ୍ ଇଣ୍ଟେଲିଜେନ୍ସ",
    "nav.expiry": "ମିଆଦ ଏବଂ FEFO",
    "nav.transfers": "ସ୍ମାର୍ଟ ପୁନଃବଣ୍ଟନ",
    "nav.procurement": "କ୍ରୟ ଯୋଜନା",
    "nav.receiving": "ଡକ୍ ଗ୍ରହଣ (GS1)",
    "nav.import": "ଆମଦାନୀ ଏବଂ NLEM",
    "nav.network": "ନେଟୱର୍କ ଇଣ୍ଟେଲିଜେନ୍ସ",
    "nav.map": "କେନ୍ଦ୍ର ମାନଚିତ୍ର",
    "nav.coldChain": "କୋଲ୍ଡ-ଚେନ୍ ମନିଟର",
    "nav.sustainability": "ସ୍ଥାୟୀ ପ୍ରଭାବ",
    "nav.assistant": "ନିଷ୍ପତ୍ତି ବ୍ରିଫିଂ",
    "nav.simulator": "ସିମୁଲେଟର",
    "nav.facilities": "କେନ୍ଦ୍ରଗୁଡ଼ିକ",
    "nav.settings": "ସେଟିଂସ୍",
    "nav.group.operations": "ଇନଭେଣ୍ଟୋରୀ ଏବଂ ପରିଚାଳନା",
    "nav.group.network": "ନେଟୱର୍କ ପରିଚାଳନା",
    "nav.group.insights": "ବିଶ୍ଳେଷଣ ଏବଂ ଯୋଜନା",
    "brand.tagline": "କ୍ଲିନିକାଲ୍ ସପ୍ଲାଏ ଇଣ୍ଟେଲିଜେନ୍ସ",
    "header.goHome": "ହୋମ୍ କୁ ଯାଆନ୍ତୁ",
    "header.accessibility": "ଭାଷା ଏବଂ ସୁଗମ୍ୟତା",
    "auth.signOut": "ସାଇନ୍ ଆଉଟ୍",
    "a11y.title": "ଭାଷା ଏବଂ ସୁଗମ୍ୟତା",
    "a11y.language": "ପ୍ରଦର୍ଶନ ଏବଂ AI ଭାଷା",
    "a11y.textSize": "ଅକ୍ଷର ଆକାର",
    "a11y.highContrast": "ଉଚ୍ଚ କଣ୍ଟ୍ରାଷ୍ଟ",
    "a11y.reducedMotion": "ଗତି କମାନ୍ତୁ",
    "a11y.readableSpacing": "ପଠନୀୟ ବ୍ୟବଧାନ",
    "a11y.reset": "ରିସେଟ୍",
    "assistant.title": "AI ନିଷ୍ପତ୍ତି ସହାୟକ",
    "assistant.subtitle": "ଯେକୌଣସି ପ୍ରମୁଖ ଭାରତୀୟ ଭାଷାରେ ପ୍ରଶ୍ନ ପଚାରନ୍ତୁ।",
    "assistant.ask": "ପଚାରନ୍ତୁ",
    "assistant.speak": "ଶୁଣନ୍ତୁ",
    "assistant.stopSpeak": "ବନ୍ଦ କରନ୍ତୁ",
    "assistant.voiceInput": "ଭଏସ୍ ଇନପୁଟ୍",
    "assistant.listening": "ଶୁଣୁଛି...",
  },
  ur: {
    "nav.commandCentre": "کمانڈ سینٹر",
    "nav.inventory": "ملٹی فیسلٹی انوینٹری",
    "nav.stockout": "اسٹاک آؤٹ انٹیلیجنس",
    "nav.expiry": "میعاد اور FEFO",
    "nav.transfers": "اسمارٹ تقسیم",
    "nav.procurement": "خریداری منصوبہ",
    "nav.receiving": "ڈاک وصولی (GS1)",
    "nav.import": "درآمد اور NLEM",
    "nav.network": "نیٹ ورک انٹیلیجنس",
    "nav.map": "سہولت نقشہ",
    "nav.coldChain": "کولڈ چین مانیٹر",
    "nav.sustainability": "پائیداری کا اثر",
    "nav.assistant": "فیصلہ بریفنگ",
    "nav.simulator": "سمیولیٹر",
    "nav.facilities": "مراکز",
    "nav.settings": "ترتیبات",
    "nav.group.operations": "انوینٹری اور آپریشنز",
    "nav.group.network": "نیٹ ورک مینجمنٹ",
    "nav.group.insights": "بصیرت اور منصوبہ بندی",
    "brand.tagline": "کلینیکل سپلائی انٹیلیجنس",
    "header.goHome": "ہوم پر جائیں",
    "header.accessibility": "زبان اور رسائی",
    "auth.signOut": "سائن آؤٹ",
    "a11y.title": "زبان اور رسائی",
    "a11y.language": "ڈسپلے اور AI زبان",
    "a11y.textSize": "متن کا سائز",
    "a11y.highContrast": "ہائی کنٹراسٹ",
    "a11y.reducedMotion": "حرکت کم کریں",
    "a11y.readableSpacing": "پڑھنے کے قابل فاصلہ",
    "a11y.reset": "ری سیٹ",
    "assistant.title": "AI فیصلہ بریفنگ اسسٹنٹ",
    "assistant.subtitle": "کسی بھی بڑی ہندوستانی زبان میں سوالات پوچھیں۔",
    "assistant.ask": "پوچھیں",
    "assistant.speak": "سنیں",
    "assistant.stopSpeak": "روکیں",
    "assistant.voiceInput": "وائس ان پٹ",
    "assistant.listening": "سن رہا ہے...",
  },
  as: {
    "nav.commandCentre": "কমাণ্ড চেণ্টাৰ",
    "nav.inventory": "মাল্টি-ফেচিলিটি ইনভেণ্টৰী",
    "nav.stockout": "ষ্টকআউট ইণ্টেলিজেন্স",
    "nav.expiry": "ম্যাদ আৰু FEFO",
    "nav.transfers": "স্মাৰ্ট পুনৰ্বণ্টন",
    "nav.procurement": "ক্ৰয় পৰিকল্পনা",
    "nav.receiving": "ডক গ্ৰহণ (GS1)",
    "nav.import": "আমদানি আৰু NLEM",
    "nav.network": "নেটৱৰ্ক ইণ্টেলিজেন্স",
    "nav.map": "সুবিধা মানচিত্ৰ",
    "nav.coldChain": "কোল্ড-চেইন মনিটৰ",
    "nav.sustainability": "বহনক্ষম প্ৰভাৱ",
    "nav.assistant": "সিদ্ধান্ত ব্ৰিফিং",
    "nav.simulator": "চিমুলেটৰ",
    "nav.facilities": "কেন্দ্ৰসমূহ",
    "nav.settings": "ছেটিংছ",
    "nav.group.operations": "ইনভেণ্টৰী আৰু কাৰ্যকলাপ",
    "nav.group.network": "নেটৱৰ্ক ব্যৱস্থাপনা",
    "nav.group.insights": "বিশ্লেষণ আৰু পৰিকল্পনা",
    "brand.tagline": "ক্লিনিকেল চাপ্লাই ইণ্টেলিজেন্স",
    "header.goHome": "হোমলৈ যাওক",
    "header.accessibility": "ভাষা আৰু সুলভতা",
    "auth.signOut": "চাইন আউট",
    "a11y.title": "ভাষা আৰু সুলভতা",
    "a11y.language": "প্ৰদৰ্শন আৰু AI ভাষা",
    "a11y.textSize": "আখৰৰ আকাৰ",
    "a11y.highContrast": "উচ্চ কনট্ৰাষ্ট",
    "a11y.reducedMotion": "গতি হ্ৰাস কৰক",
    "a11y.readableSpacing": "পঢ়িব পৰা ব্যৱধান",
    "a11y.reset": "ৰিছেট",
    "assistant.title": "AI সিদ্ধান্ত সহায়ক",
    "assistant.subtitle": "যিকোনো মুখ্য ভাৰতীয় ভাষাত প্ৰশ্ন সোধক।",
    "assistant.ask": "সোধক",
    "assistant.speak": "শুনক",
    "assistant.stopSpeak": "বন্ধ কৰক",
    "assistant.voiceInput": "ভইচ ইনপুট",
    "assistant.listening": "শুনি আছে...",
  },
};

interface AccessibilityContextValue {
  settings: AccessibilitySettings;
  currentLanguage: IndianLanguageOption;
  setLanguage: (language: IndianLanguageCode) => void;
  setFontScale: (fontScale: FontScale) => void;
  setHighContrast: (enabled: boolean) => void;
  setReducedMotion: (enabled: boolean) => void;
  setReadableSpacing: (enabled: boolean) => void;
  resetDefaults: () => void;
  t: (key: TranslationKey, fallback?: string) => string;
}

const AccessibilityContext = createContext<AccessibilityContextValue | undefined>(undefined);

function loadInitialSettings(): AccessibilitySettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AccessibilitySettings>;
    const validLang = INDIAN_LANGUAGES.some((l) => l.code === parsed.language)
      ? (parsed.language as IndianLanguageCode)
      : "en";
    const validScale: FontScale =
      parsed.fontScale === "large" || parsed.fontScale === "xl" ? parsed.fontScale : "normal";
    return {
      language: validLang,
      fontScale: validScale,
      highContrast: Boolean(parsed.highContrast),
      reducedMotion: Boolean(parsed.reducedMotion),
      readableSpacing: Boolean(parsed.readableSpacing),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const AccessibilityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AccessibilitySettings>(loadInitialSettings);

  const currentLanguage = useMemo(
    () => INDIAN_LANGUAGES.find((l) => l.code === settings.language) ?? INDIAN_LANGUAGES[0],
    [settings.language]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota / private-mode errors.
    }

    const root = document.documentElement;
    root.lang = currentLanguage.code;
    root.dir = currentLanguage.dir ?? "ltr";
    root.dataset.fontScale = settings.fontScale;
    root.dataset.highContrast = settings.highContrast ? "true" : "false";
    root.dataset.reducedMotion = settings.reducedMotion ? "true" : "false";
    root.dataset.readableSpacing = settings.readableSpacing ? "true" : "false";
  }, [settings, currentLanguage]);

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      settings,
      currentLanguage,
      setLanguage: (language) => setSettings((prev) => ({ ...prev, language })),
      setFontScale: (fontScale) => setSettings((prev) => ({ ...prev, fontScale })),
      setHighContrast: (highContrast) => setSettings((prev) => ({ ...prev, highContrast })),
      setReducedMotion: (reducedMotion) => setSettings((prev) => ({ ...prev, reducedMotion })),
      setReadableSpacing: (readableSpacing) => setSettings((prev) => ({ ...prev, readableSpacing })),
      resetDefaults: () => setSettings(DEFAULT_SETTINGS),
      t: (key, fallback) =>
        TRANSLATIONS[settings.language]?.[key] ??
        TRANSLATIONS.en[key] ??
        fallback ??
        key,
    }),
    [settings, currentLanguage]
  );

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
};

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) {
    return {
      settings: DEFAULT_SETTINGS,
      currentLanguage: INDIAN_LANGUAGES[0],
      setLanguage: () => {},
      setFontScale: () => {},
      setHighContrast: () => {},
      setReducedMotion: () => {},
      setReadableSpacing: () => {},
      resetDefaults: () => {},
      t: (key, fallback) => TRANSLATIONS.en[key] ?? fallback ?? key,
    };
  }
  return ctx;
}
