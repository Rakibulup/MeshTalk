/* MeshTalk UI: shared helpers and the main screens. Networking lives in Java (window.Android). */
(function () {
  'use strict';

  var TEXT = {
    bn: {
      home: 'হোম', chats: 'চ্যাট', nearby: 'কাছাকাছি', settings: 'সেটিংস',
      recent: 'সাম্প্রতিক কথোপকথন', empty: 'এখনো কোনো কথোপকথন নেই। "কাছাকাছি" থেকে অন্য ফোনের সাথে যুক্ত হোন।',
      search: 'খুঁজুন', find: 'ডিভাইস খোঁজা শুরু করুন', stop: 'খোঁজা বন্ধ করুন', disconnect: 'সব সংযোগ বিচ্ছিন্ন করুন',
      searching: 'খোঁজা হচ্ছে... অন্য ফোনেও এই বাটন চাপুন। ১ মিনিট পর নিজে থেমে যাবে।', off: 'বন্ধ আছে',
      getApp: 'অ্যান্ড্রয়েড অ্যাপ নামান', reaching: 'ফোনটি খোঁজা হচ্ছে...', unreachable: 'ফোনটি কাছে পাওয়া যায়নি', notNearby: 'এই আইডির সাথে কাছাকাছি পেয়ার করা নেই',
      background: 'ব্যাকগ্রাউন্ডে চালু রাখুন', backgroundHelp: 'কল ও মেসেজ সময়মতো পেতে অনুমতি দিন',
      connect: 'যুক্ত করুন', connecting: 'যুক্ত হচ্ছে...', open: 'চ্যাট', pair: 'পেয়ার করুন', relayPeer: 'রিলে ফোন', online: 'সংযুক্ত',
      write: 'মেসেজ লিখুন...', send: 'পাঠান', sending: 'যাচ্ছে', sent: 'পাঠানো হয়েছে', queued: 'অপেক্ষায়', delivered: 'পৌঁছেছে', seen: 'দেখেছেন', failed: 'যায়নি',
      relay: 'অন্য ফোন হয়ে যাবে', viaNet: 'ইন্টারনেটে',
      newChat: 'আইডি দিয়ে নতুন চ্যাট', newChatHelp: 'বন্ধুর কথাজাল আইডি লিখুন', add: 'চ্যাট শুরু করুন', badId: 'আইডি ঠিক নয় (যেমন MT-1A2B3C)',
      call: 'অডিও কল', calling: 'কল যাচ্ছে...', incoming: 'ভয়েস কল আসছে', incomingVideo: 'ভিডিও কল আসছে', end: 'কল কাটুন',
      speaker: 'স্পিকার', mute: 'মিউট', muted: 'মিউট করা', video: 'ভিডিও কল', camera: 'ক্যামেরা', flip: 'ঘুরান',
      voiceCall: 'ভয়েস কল', missed: 'মিসড কল', noAnswer: 'কল ধরেনি', mic: 'মাইক্রোফোনের অনুমতি দেওয়া হয়নি।',
      request: 'সংযোগের অনুরোধ', compare: 'দুই ফোনে একই কোড দেখা যাচ্ছে কি না মিলিয়ে নিন।', accept: 'গ্রহণ', reject: 'বাতিল',
      yourName: 'আপনার নাম', save: 'সংরক্ষণ', saved: 'সংরক্ষিত হয়েছে', theme: 'থিম', system: 'সিস্টেম', light: 'লাইট', dark: 'ডার্ক', language: 'ভাষা',
      id: 'ডিভাইস আইডি', copyShare: 'আইডি শেয়ার করুন', shareText: 'কথাজালে আমার আইডি:',
      secConnect: 'সংযোগ', secLook: 'চেহারা', secData: 'ডেটা ও তথ্য',
      auto: 'নিজে থেকে যুক্ত হবে', autoHelp: 'চালু করলে অ্যাপ নিজে থেকেই পেয়ার করা ফোন খুঁজবে',
      relayMode: 'রিলে মোড (পাল্লা বাড়ান)', relayHelp: 'প্রস্তাবিত: চালু রাখুন, আপনার ও অন্যদের মেসেজ আরও দূরে পৌঁছাবে',
      sounds: 'মেসেজের শব্দ', soundsHelp: 'পাঠানো ও আসার সময়',
      internet: 'ইন্টারনেট মোড', server: 'সার্ভারের ঠিকানা (খালি = অ্যাপের নিজেরটা)', accessKey: 'ACCESS_KEY (না থাকলে খালি)', connectNet: 'সংযোগ করুন', netOn: 'সংযুক্ত', netOff: 'চালু নয়',
      clear: 'সব চ্যাট মুছুন', confirmClear: 'সব মেসেজ মুছে যাবে।', about: 'অ্যাপ সম্পর্কে', encrypted: 'মেসেজ end-to-end এনক্রিপ্টেড',
      profile: 'প্রোফাইল', message: 'মেসেজ', nickname: 'ডাকনাম বদলান', safety: 'নিরাপত্তা কোড', safetyHelp: 'দুই ফোনে একই হলে মাঝে কেউ নেই।', noKey: 'এখনো পাওয়া যায়নি',
      status: 'অবস্থা', firstChat: 'প্রথম কথা', messagesCount: 'মেসেজ', voiceCount: 'ভয়েস মেসেজ', paired: 'পেয়ার করা আছে', notPaired: 'পেয়ার করা নেই',
      forget: 'পেয়ারিং ও চ্যাট মুছুন', confirmForget: 'এই ফোনের পেয়ারিং ও চ্যাট মুছে যাবে।',
      reply: 'রিপ্লাই', copy: 'কপি', edit: 'এডিট', delMe: 'আমার থেকে মুছুন', delAll: 'সবার থেকে মুছুন', deleted: 'মেসেজটি মুছে ফেলা হয়েছে', edited: 'এডিট করা',
      editing: 'মেসেজ এডিট করছেন', you: 'আপনি', copied: 'কপি হয়েছে',
      contacts: 'সেভ করা কন্টাক্ট', newGroup: 'নতুন গ্রুপ', group: 'গ্রুপ', groupName: 'গ্রুপের নাম', createGroup: 'গ্রুপ তৈরি করুন', pickMembers: 'কাদের নেবেন বেছে নিন', noContacts: 'আগে কারো সাথে একটা চ্যাট শুরু করুন', groupFull: 'এক গ্রুপে সর্বোচ্চ ১৬ জন', groupInfo: 'গ্রুপের তথ্য', members: 'সদস্য', membersCount: ' জন সদস্য', admin: 'অ্যাডমিন', addMember: 'সদস্য যোগ', removeMember: 'বাদ দিন', confirmRemove: 'গ্রুপ থেকে বাদ দেবেন?', leaveGroup: 'গ্রুপ থেকে বের হোন', confirmLeave: 'এই গ্রুপ থেকে বের হয়ে যাবেন?', notMember: 'আপনি আর এই গ্রুপে নেই', themeMine: 'শুধু আপনার ফোনে', whatsNew: 'নতুন যা আছে', hideNotice: 'স্থায়ী নোটিফিকেশন লুকান', hideNoticeHelp: '"সংযোগ চালু আছে" লেখাটি',
      hideNoticeSteps: 'যে পাতা খুলবে সেখানে নোটিফিকেশন দেখানোর সুইচটি বন্ধ করুন। অ্যাপ আগের মতোই চলবে, মেসেজ ও কল আসবে।', openSettings: 'সেটিংস খুলুন', calls: 'কল', ringing: 'রিং হচ্ছে...', swipeUp: 'উপরে টানুন', noCalls: 'এখনো কোনো কল নেই', outCall: 'আপনি কল করেছেন', inCall: 'কল এসেছিল', pin: 'পিন করুন', unpin: 'পিন সরান', mute: 'মিউট', unmute: 'আনমিউট', archive: 'আর্কাইভ', unarchive: 'আর্কাইভ থেকে ফেরান', archivedTitle: 'আর্কাইভ করা',
      deleteChat: 'চ্যাট মুছুন', confirmDelete: 'বাছা চ্যাটের সব মেসেজ আপনার ফোন থেকে মুছে যাবে।', more: 'আরও', markRead: 'পড়া হয়েছে ধরুন', markUnread: 'না-পড়া করে রাখুন', selectAll: 'সব বাছুন',
      block: 'ব্লক করুন', unblock: 'আনব্লক', confirmBlock: 'ব্লক করলে তার মেসেজ ও কল আর আসবে না।', blockedTag: 'ব্লক করা', blockedList: 'ব্লক করা কন্টাক্ট', noneBlocked: 'কাউকে ব্লক করা নেই', youBlocked: 'আপনি এই কন্টাক্টকে ব্লক করেছেন',
      allChats: 'সব', unreadChats: 'না-পড়া', select: 'সিলেক্ট করুন', forward: 'ফরওয়ার্ড', forwarded: 'পাঠানো হচ্ছে', searchChat: 'চ্যাটে খুঁজুন', noResult: 'কিছু পাওয়া যায়নি', pinned: 'পিন করা মেসেজ',
      updateTitle: 'নতুন আপডেট এসেছে', updateText: 'নামিয়ে আগের অ্যাপের ওপরই ইনস্টল করুন। চ্যাট মুছবে না।', updateNow: 'আপডেট করুন', later: 'পরে', appName: 'কথাজাল', version: 'ভার্সন', madeBy: 'তৈরি করেছেন রাকিবুল (তন্ময়)',
      aboutText: 'ইন্টারনেট থাকুক বা না থাকুক, কথা চলবে। কাছের ফোনের সাথে সরাসরি, দূরের মানুষের সাথে ইন্টারনেটে মেসেজ, ছবি, ভয়েস, অডিও ও ভিডিও কল।', active: 'অ্যাক্টিভ', justNow: 'এইমাত্র অ্যাক্টিভ ছিলেন', minAgo: ' মিনিট আগে অ্যাক্টিভ', hourAgo: ' ঘণ্টা আগে অ্যাক্টিভ', lastSeen: 'শেষ দেখা ',
      showSeen: 'অ্যাক্টিভ অবস্থা দেখান', showSeenHelp: 'বন্ধ করলে কেউ আপনাকে অ্যাক্টিভ বা শেষ দেখা দেখবে না',
      chatTheme: 'চ্যাট থিম', wallpaper: 'ব্যাকগ্রাউন্ড ছবি', chooseWall: 'ছবি বাছুন', removeWall: 'ছবি সরান', clarity: 'ছবি কতটা স্পষ্ট', themeLocal: 'থিম ও ছবি দুজনের ফোনেই দেখা যাবে', themeChanged: ' চ্যাট থিম বদলেছেন', done: 'হয়ে গেছে', lite: 'সাধারণ মান', busy: 'উনি এখন অন্য কলে আছেন।', today: 'আজ', yesterday: 'গতকাল', cancel: 'বাতিল', ok: 'ঠিক আছে', yesDelete: 'মুছে ফেলুন', trust: 'বিশ্বাস করুন', profilePhoto: 'প্রোফাইল ছবি', choosePhoto: 'নতুন ছবি বাছুন', removePhoto: 'ছবি সরিয়ে দিন', toBottom: 'নিচে যান',
      photo: 'ছবি', photoFail: 'ছবিটি পাঠানো যায়নি।', download: 'ফোনে সেভ করুন', saved2: 'গ্যালারিতে সেভ হয়েছে', voice: 'ভয়েস মেসেজ', recording: 'রেকর্ড হচ্ছে', isTyping: 'লিখছেন...', isRecording: 'ভয়েস রেকর্ড করছেন...', voiceFail: 'ভয়েস রেকর্ড করা যায়নি।',
      connectFailed: 'সংযোগ হয়নি।', noApp: 'এই পেজ শুধু Android অ্যাপের ভেতরে কাজ করে।',
      permission: 'অনুমতি দেওয়া হয়নি। ফোনের Settings থেকে অ্যাপের অনুমতি চালু করুন।',
      bluetooth_off: 'Bluetooth চালু করে আবার চেষ্টা করুন।', wifi_off: 'Wi-Fi বন্ধ, তাই Bluetooth দিয়ে খোঁজা হচ্ছে।',
      location_off: 'Location চালু করে আবার চেষ্টা করুন।', start_failed: 'খোঁজা শুরু করা যায়নি।',
      pair_mismatch: 'পেয়ারিং মেলেনি। দুই ফোনেই চ্যাটটি মুছে আবার যুক্ত করুন।',
      keyChanged: 'এই আইডির নিরাপত্তা কোড বদলে গেছে (নতুন ইনস্টল হতে পারে)। নতুনটি বিশ্বাস করবেন?', noNetPeer: 'প্রাপক এখনো ইন্টারনেট মোড চালু করেননি।',
      badKey: 'ACCESS_KEY ভুল।', idTaken: 'এই আইডি সার্ভারে অন্য ফোনের নামে আছে।', netFailed: 'সার্ভারে সমস্যা হয়েছে।', unreadable: 'একটি মেসেজ পড়া যায়নি।',
      netCallFailed: 'কল সংযোগ হয়নি। নেটওয়ার্ক বদলে চেষ্টা করুন (বা TURN চালু করুন)।', sameWifi: 'ইন্টারনেট ছাড়া ভিডিও কলে দুই ফোনকে একই Wi-Fi বা হটস্পটে থাকতে হবে।',
      camMic: 'ক্যামেরা/মাইক্রোফোন ব্যবহার করা যায়নি।'
    },
    en: {
      home: 'Home', chats: 'Chats', nearby: 'Nearby', settings: 'Settings',
      recent: 'Recent conversations', empty: 'No conversations yet. Connect to another phone from "Nearby".',
      search: 'Search', find: 'Start finding devices', stop: 'Stop searching', disconnect: 'Disconnect all',
      searching: 'Searching... press this button on the other phone too. Stops after 1 minute.', off: 'Not searching',
      getApp: 'Get the Android app', reaching: 'Looking for the phone...', unreachable: 'That phone is not nearby', notNearby: 'Not paired with this ID nearby',
      background: 'Keep running in background', backgroundHelp: 'Allow this so calls and messages arrive on time',
      connect: 'Connect', connecting: 'Connecting...', open: 'Chat', pair: 'Pair', relayPeer: 'Relay phone', online: 'Connected',
      write: 'Write a message...', send: 'Send', sending: 'Sending', sent: 'Sent', queued: 'Waiting', delivered: 'Delivered', seen: 'Seen', failed: 'Not sent',
      relay: 'Goes through other phones', viaNet: 'On the internet',
      newChat: 'New chat by ID', newChatHelp: 'Enter your friend\'s Kothajal ID', add: 'Start chat', badId: 'Invalid ID (like MT-1A2B3C)',
      call: 'Voice call', calling: 'Calling...', incoming: 'Incoming voice call', incomingVideo: 'Incoming video call', end: 'End call',
      speaker: 'Speaker', mute: 'Mute', muted: 'Muted', video: 'Video call', camera: 'Camera', flip: 'Flip',
      voiceCall: 'Voice call', missed: 'Missed call', noAnswer: 'No answer', mic: 'Microphone permission denied.',
      request: 'Connection request', compare: 'Check that both phones show the same code.', accept: 'Accept', reject: 'Reject',
      yourName: 'Your name', save: 'Save', saved: 'Saved', theme: 'Theme', system: 'System', light: 'Light', dark: 'Dark', language: 'Language',
      id: 'Device ID', copyShare: 'Share my ID', shareText: 'My Kothajal ID:',
      secConnect: 'Connection', secLook: 'Appearance', secData: 'Data and info',
      auto: 'Connect automatically', autoHelp: 'When on, the app searches for paired phones by itself',
      relayMode: 'Relay mode (longer range)', relayHelp: 'Recommended: keep it on so your messages and others reach farther',
      sounds: 'Message sounds', soundsHelp: 'On send and receive',
      internet: 'Internet mode', server: 'Server address (empty = built-in)', accessKey: 'ACCESS_KEY (if any)', connectNet: 'Connect', netOn: 'Connected', netOff: 'Off',
      clear: 'Delete all chats', confirmClear: 'All messages will be deleted.', about: 'About', encrypted: 'Messages are end-to-end encrypted',
      profile: 'Profile', message: 'Message', nickname: 'Change nickname', safety: 'Safety code', safetyHelp: 'If both phones match, nobody is in between.', noKey: 'Not available yet',
      status: 'Status', firstChat: 'First chat', messagesCount: 'Messages', voiceCount: 'Voice messages', paired: 'Paired', notPaired: 'Not paired',
      forget: 'Delete pairing and chat', confirmForget: 'This pairing and chat will be deleted.',
      reply: 'Reply', copy: 'Copy', edit: 'Edit', delMe: 'Delete for me', delAll: 'Delete for everyone', deleted: 'This message was deleted', edited: 'edited',
      editing: 'Editing message', you: 'You', copied: 'Copied',
      contacts: 'Saved contacts', newGroup: 'New group', group: 'Group', groupName: 'Group name', createGroup: 'Create group', pickMembers: 'Choose who to add', noContacts: 'Start a chat with someone first', groupFull: 'A group can have at most 16 people', groupInfo: 'Group info', members: 'Members', membersCount: ' members', admin: 'Admin', addMember: 'Add people', removeMember: 'Remove', confirmRemove: 'remove from the group?', leaveGroup: 'Leave group', confirmLeave: 'Leave this group?', notMember: 'You are no longer in this group', themeMine: 'On your phone only', whatsNew: 'What is new', hideNotice: 'Hide the permanent notification', hideNoticeHelp: 'The "Connection is on" notice',
      hideNoticeSteps: 'On the page that opens, switch off showing this notification. The app keeps working: messages and calls still arrive.', openSettings: 'Open settings', calls: 'Calls', ringing: 'Ringing...', swipeUp: 'Swipe up', noCalls: 'No calls yet', outCall: 'Outgoing', inCall: 'Incoming', pin: 'Pin', unpin: 'Unpin', mute: 'Mute', unmute: 'Unmute', archive: 'Archive', unarchive: 'Unarchive', archivedTitle: 'Archived',
      deleteChat: 'Delete chat', confirmDelete: 'All messages of the selected chats will be deleted from your phone.', more: 'More', markRead: 'Mark as read', markUnread: 'Mark as unread', selectAll: 'Select all',
      block: 'Block', unblock: 'Unblock', confirmBlock: 'Their messages and calls will no longer arrive.', blockedTag: 'Blocked', blockedList: 'Blocked contacts', noneBlocked: 'Nobody is blocked', youBlocked: 'You blocked this contact',
      allChats: 'All', unreadChats: 'Unread', select: 'Select', forward: 'Forward', forwarded: 'Sending', searchChat: 'Search in chat', noResult: 'Nothing found', pinned: 'Pinned message',
      updateTitle: 'A new update is ready', updateText: 'Download it and install over this app. Your chats stay.', updateNow: 'Update', later: 'Later', appName: 'Kothajal', version: 'Version', madeBy: 'Made by Rakibul (Tanmoy)',
      aboutText: 'Talk with or without the internet: directly with phones nearby, and over the internet with people far away. Messages, photos, voice, audio and video calls.', active: 'Active now', justNow: 'Active just now', minAgo: ' min ago', hourAgo: ' h ago', lastSeen: 'Last seen ',
      showSeen: 'Show when I am active', showSeenHelp: 'When off, nobody sees you as active or your last seen',
      chatTheme: 'Chat theme', wallpaper: 'Background picture', chooseWall: 'Choose a picture', removeWall: 'Remove picture', clarity: 'How clearly it shows', themeLocal: 'The theme and picture show on both phones', themeChanged: ' changed the chat theme', done: 'Done', lite: 'basic quality', busy: 'The other person is on another call.', today: 'Today', yesterday: 'Yesterday', cancel: 'Cancel', ok: 'OK', yesDelete: 'Delete', trust: 'Trust', profilePhoto: 'Profile photo', choosePhoto: 'Choose a new photo', removePhoto: 'Remove photo', toBottom: 'Go to bottom',
      photo: 'Photo', photoFail: 'Could not send the photo.', download: 'Save to phone', saved2: 'Saved to gallery', voice: 'Voice message', recording: 'Recording', isTyping: 'typing...', isRecording: 'recording voice...', voiceFail: 'Could not record voice.',
      connectFailed: 'Connection failed.', noApp: 'This page only works inside the Android app.',
      permission: 'Permission denied. Enable it in the phone Settings.',
      bluetooth_off: 'Turn on Bluetooth and try again.', wifi_off: 'Wi-Fi is off, searching with Bluetooth.',
      location_off: 'Turn on Location and try again.', start_failed: 'Could not start searching.',
      pair_mismatch: 'Pairing does not match. Delete the chat on both phones and connect again.',
      keyChanged: 'The safety code for this ID changed (maybe reinstalled). Trust the new one?', noNetPeer: 'The receiver has not turned on internet mode yet.',
      badKey: 'Wrong ACCESS_KEY.', idTaken: 'This ID belongs to another phone on the server.', netFailed: 'Server problem.', unreadable: 'A message could not be read.',
      netCallFailed: 'Call could not connect. Try another network (or enable TURN).', sameWifi: 'Without internet, video calls need both phones on the same Wi-Fi or hotspot.',
      camMic: 'Camera or microphone is not available.'
    }
  };

  var ICONS = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', chats: 'M4 5h16v11H9l-5 4z',
    nearby: 'M12 12h.01M8.5 15.5a5 5 0 010-7M15.5 8.5a5 5 0 010 7M5.6 18.4a9 9 0 010-12.8M18.4 5.6a9 9 0 010 12.8',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', back: 'M15 5l-7 7 7 7', send: 'M4 12l16-8-6 16-3-6z',
    phone: 'M6 3h4l2 5-3 2a12 12 0 005 5l2-3 5 2v4a2 2 0 01-2 2A16 16 0 014 5a2 2 0 012-2z',
    mic: 'M9 6a3 3 0 016 0v5a3 3 0 01-6 0zM5 11a7 7 0 0014 0M12 18v3',
    micOff: 'M9 6a3 3 0 016 0v5a3 3 0 01-6 0zM5 11a7 7 0 0014 0M12 18v3M4 4l16 16',
    speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', video: 'M4 6h11v12H4zM15 10l6-3v10l-6-3',
    flip: 'M4 9a8 8 0 0114-3l2 2M20 4v4h-4M20 15a8 8 0 01-14 3l-2-2M4 20v-4h4',
    smile: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8.5 14a4.5 4.5 0 007 0M9 9.5h.01M15 9.5h.01',
    pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6', bellOff: 'M6 16V10a6 6 0 0112 0v6l2 2H4zM10 21h4M3.5 3.5l17 17',
    archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4', more: 'M12 6h.01M12 12h.01M12 18h.01', forward: 'M14 6l6 6-6 6M20 12H9a5 5 0 00-5 5v1',
    block: 'M12 4a8 8 0 100 16 8 8 0 000-16zM6.5 6.5l11 11', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
    download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
    compose: 'M12 5H5v14h14v-7M9 15l1-4 8-8 3 3-8 8z', close: 'M6 6l12 12M18 6L6 18', reply: 'M9 7l-5 5 5 5M4 12h9a7 7 0 017 7',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', play: 'M8 5l11 7-11 7z', pause: 'M9 5v14M15 5v14',
    user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21a8 8 0 0116 0', link: 'M10 14l4-4M8 12l-3 3a3 3 0 004 4l3-3M16 12l3-3a3 3 0 00-4-4l-3 3',
    users: 'M9 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM3 20a6 6 0 0112 0M16 5.5a3.5 3.5 0 010 6.5M18 15a6 6 0 013 5',
    relay: 'M5 19h.01M12 5h.01M19 19h.01M12 12h.01M12 12V6M12 12l-6 6M12 12l6 6', globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    moon: 'M20 14A8 8 0 1110 4a7 7 0 0010 10z', bell: 'M6 16V10a6 6 0 0112 0v6l2 2H4zM10 21h4', share: 'M12 15V4M8 8l4-4 4 4M5 12v8h14v-8',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
    check: 'M5 13l4 4L19 7', checks: 'M2 13l4 4L16 7M11 16l1 1L22 7', clock: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2',
    down: 'M6 9l6 6 6-6', plus: 'M12 5v14M5 12h14', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z', info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8h.01', right: 'M9 5l7 7-7 7'
  };

  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var me = load('me', null);
  if (!me) {
    var id = 'MT-' + Math.random().toString(16).slice(2, 8).toUpperCase();
    me = { id: id, name: 'User ' + id.slice(3, 6), lang: 'bn', theme: 'system' };
    store('me', me);
  }
  var chats = load('chats', {});   // deviceId -> {name, nick, unread, messages: []}
  var peers = {};                  // endpointId -> {id, name, state}
  var requests = [];
  var prefs = { auto: false, relay: false };
  var tab = 'home', openId = null, profileId = null, searching = false, toastTimer, clock = null;
  var call = { state: 'idle', name: '' }, nightMode = false, netOpen = false, shown = false;

  function t(key) { return TEXT[me.lang][key] || key; }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;   // never innerHTML: names and messages come from other phones
    return node;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function button(cls, label, action) {
    var b = el('button', cls, label);
    b.onclick = action;
    return b;
  }
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ic i-' + name);
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }
  function iconButton(cls, name, label, action) {
    var b = button(cls, undefined, action);
    b.appendChild(icon(name));
    b.setAttribute('aria-label', label);
    return b;
  }
  function logo() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('class', 'logo');
    [['rect', { x: 2, y: 2, width: 44, height: 44, rx: 14, fill: '#12b8a6' }],
      ['path', { d: 'M9 13a5 5 0 015-5h20a5 5 0 015 5v15a5 5 0 01-5 5H21l-9 7v-7.500a5 5 0 01-3-4.500z', fill: '#fff' }],
      ['path', { d: 'M16 25l8-10 8 10M16 25h16', fill: 'none', stroke: '#12b8a6', 'stroke-width': 2.5 }],
      ['circle', { cx: 24, cy: 15, r: 3.6, fill: '#0d5c55' }], ['circle', { cx: 16, cy: 25, r: 3.6, fill: '#0d5c55' }],
      ['circle', { cx: 32, cy: 25, r: 3.6, fill: '#0d5c55' }]
    ].forEach(function (part) {
      var node = document.createElementNS(ns, part[0]);
      for (var key in part[1]) node.setAttribute(key, part[1][key]);
      svg.appendChild(node);
    });
    return svg;
  }
  function firstChar(name) { return Array.from ? Array.from(name)[0].toUpperCase() : name.charAt(0); }
  function avatar(name, online, photo) {
    var a = el('div', 'avatar', photo ? undefined : firstChar(name || '?'));
    if (photo) {
      var img = el('img');
      img.alt = '';
      img.src = 'data:image/jpeg;base64,' + photo;
      a.appendChild(img);
    }
    var hue = 0;
    for (var i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    a.style.background = 'linear-gradient(135deg,hsl(' + hue + ',62%,52%),hsl(' + (hue + 40) % 360 + ',62%,38%))';
    if (online) a.appendChild(el('i', 'dot'));
    return a;
  }
  function toast(message) {
    $('toast').textContent = '';
    add($('toast'), add(el('span', 'tmark'), icon('info')), el('span', '', message));
    $('toast').className = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').className = 'hidden'; }, 3500);
  }
  // Questions and notices in the app's own style, in place of the system's boxes.
  var asking = [];
  function ask(message, yes, danger, no) {
    return new Promise(function (resolve) {
      var screen = el('div', 'overlay confirm'), mark = el('span', 'qmark' + (danger ? ' danger' : ''));
      mark.appendChild(icon(danger ? 'trash' : 'info'));
      function done(answer) {
        if (!screen.parentNode) return;
        screen.parentNode.removeChild(screen);
        asking.splice(asking.indexOf(done), 1);
        resolve(answer);
      }
      var row = el('div', 'row');
      if (no !== null) row.appendChild(button('btn ghost', no || t('cancel'), function () { done(false); }));
      row.appendChild(button('btn' + (danger ? ' red' : ''), yes || t('ok'), function () { done(true); }));
      add(screen, add(el('div', 'card box'), mark, el('p', 'qtext', message), row));
      asking.push(done);
      document.body.appendChild(screen);
    });
  }
  function visible() { return window.WEB ? !document.hidden : shown; }
  function sameDay(a, b) { return a.toDateString() === b.toDateString(); }
  function dayLabel(time, short) {
    var date = new Date(time), now = new Date();
    if (sameDay(date, now)) return t('today');
    now.setDate(now.getDate() - 1);
    if (sameDay(date, now)) return t('yesterday');
    return date.toLocaleDateString(me.lang === 'bn' ? 'bn-BD' : 'en-GB',
      short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function listTime(time) { return sameDay(new Date(time), new Date()) ? clockText(time) : dayLabel(time, true); }
  function ticks(m) {
    var tick = el('span', 'tick ' + m.status);
    tick.appendChild(icon(m.status === 'seen' ? 'checks' : m.status === 'sent' || m.status === 'delivered' ? 'check' : 'clock'));
    tick.setAttribute('role', 'img');
    tick.setAttribute('aria-label', t(m.status));
    tick.title = t(m.status);
    return tick;
  }

  // Active by a direct link or on the internet.
  function isOnline(id) {
    if (window.Manage.blocked(id) || window.Groups.is(id)) return false;
    var s = window.Net.seen(id);
    return !!endpointOf(id) || !!(s && s.on);
  }
  function statusOf(id) {
    if (window.Groups.is(id)) return window.Groups.summary(id);
    if (window.Manage.blocked(id)) return t('blockedTag');
    if (endpointOf(id)) return t('online');
    var s = window.Net.seen(id);
    if (!s) return window.Net.ready() ? t('viaNet') : t('relay');
    if (s.on) return t('active');
    var minutes = Math.floor((Date.now() - s.at) / 60000);
    if (minutes < 1) return t('justNow');
    if (minutes < 60) return minutes + t('minAgo');
    if (minutes < 24 * 60) return Math.floor(minutes / 60) + t('hourAgo');
    return t('lastSeen') + dayLabel(s.at, true) + ', ' + clockText(s.at);
  }

  document.addEventListener('visibilitychange', function () { if (window.WEB && !document.hidden && openId) refresh(); });

  function native(method) {
    if (!window.Android) { toast(t('noApp')); return false; }
    var args = Array.prototype.slice.call(arguments, 1);
    window.Android[method].apply(window.Android, args);
    return true;
  }
  function endpointOf(deviceId) {
    for (var key in peers) if (peers[key].id === deviceId && peers[key].state === 'connected') return key;
    return null;
  }
  function chatName(chat) { return chat.nick || chat.name; }
  function chatFor(peer) {
    var chat = chats[peer.id] || (chats[peer.id] = { name: peer.name, unread: 0, messages: [] });
    if (peer.name && peer.name !== peer.id) chat.name = peer.name;
    return chat;
  }
  function saveChats() { store('chats', chats); }
  function clockText(time) { return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  function dateText(time) { return new Date(time).toLocaleDateString(me.lang === 'bn' ? 'bn-BD' : 'en-GB'); }
  function duration(seconds) {
    var s = seconds % 60;
    return Math.floor(seconds / 60) + ':' + (s < 10 ? '0' : '') + s;
  }
  function preview(m) {
    if (m.deleted) return t('deleted');
    if (m.call) {
      if (m.call.answered) return t(m.call.video ? 'video' : 'voiceCall') + ' · ' + duration(m.call.seconds);
      return t(m.mine ? 'noAnswer' : 'missed');
    }
    if (m.image) return t('photo');
    if (m.audio) return t('voice') + ' · ' + duration(m.audio.seconds);
    return m.text;
  }
  // The same words with a small drawing in front, for lists and quotes.
  function previewKind(m) {
    return m.deleted ? '' : m.call ? (m.call.video ? 'video' : 'call') : m.image ? 'image' : m.audio ? 'voice' : '';
  }
  var KIND_ICONS = { image: 'image', voice: 'mic', call: 'phone', video: 'video' };
  function snippet(cls, text, kind) {
    var box = el('div', cls);
    if (KIND_ICONS[kind]) {
      var mark = icon(KIND_ICONS[kind]);
      mark.setAttribute('class', 'ic mini');
      box.appendChild(mark);
    }
    box.appendChild(document.createTextNode(text));
    return box;
  }

  // ---- theme: Android tells us the system setting and colours its own bars to match ----
  function applyTheme() {
    var dark = me.theme === 'dark' || (me.theme === 'system' && nightMode);
    document.body.className = dark ? 'dark' : '';
    if (window.Android) window.Android.theme(dark);
  }

  // ---- bottom sheet ----
  function sheet(build) {
    var box = $('sheet');
    box.textContent = '';
    var panel = el('div', 'panel');
    build(panel, closeSheet);
    add(box, el('div', 'handle'), panel);
    box.className = '';
    box.onclick = function (e) { if (e.target === box) closeSheet(); };
  }
  function closeSheet() { $('sheet').className = 'hidden'; $('sheet').textContent = ''; }

  function row(title, sub, side, action, online, photo) {
    var card = el('div', 'item');
    add(card, avatar(title, online, photo), add(el('div', 'grow'), el('div', 'title', title), typeof sub === 'string' ? el('div', 'muted', sub) : sub), side);
    if (action) card.onclick = action;
    return card;
  }

  function newChatSheet() {
    sheet(function (panel, close) {
      var input = el('input');
      input.placeholder = 'MT-XXXXXX';
      input.className = 'idinput';
      function start(other) {
        chatFor({ id: other, name: chats[other] ? chats[other].name : other });
        close();
        openChat(other);
      }
      var group = add(el('div', 'srow archive'), icon('users'), el('div', 'grow stitle', t('newGroup')));
      group.onclick = window.Groups.create;
      add(panel, el('h2', '', t('newChat')), group, el('p', 'muted', t('newChatHelp')), input,
        button('btn wide', t('add'), function () {
          var other = input.value.trim().toUpperCase();
          if (!/^MT-[0-9A-F]{4,8}$/.test(other) || other === me.id) { toast(t('badId')); return; }
          start(other);
        }));
      var ids = Object.keys(chats).filter(function (k) { return !chats[k].group; }).sort(function (a, b) { return chatName(chats[a]).localeCompare(chatName(chats[b])); });
      if (!ids.length) return;
      var search = el('input', 'search');
      search.placeholder = t('search');
      var list = el('div', 'list contacts');
      function fill() {
        var filter = search.value.toLowerCase();
        list.textContent = '';
        ids.forEach(function (k) {
          if ((chatName(chats[k]) + ' ' + k).toLowerCase().indexOf(filter) < 0) return;
          list.appendChild(row(chatName(chats[k]), window.Net.seen(k) ? statusOf(k) : k, null, function () { start(k); }, isOnline(k), chats[k].photo));
        });
      }
      search.oninput = fill;
      fill();
      add(panel, el('h3', '', t('contacts')), ids.length > 5 ? search : null, list);
    });
  }

  function header(title, action) {
    return add(el('div', 'header'), title, action);
  }

  // ---- settings ----
  function group(label, rows) {
    var card = el('div', 'group');
    rows.forEach(function (r) { if (r) card.appendChild(r); });
    return add(el('div'), el('h3', '', label), card);
  }
  function setting(iconName, color, title, sub, end, action) {
    var badge = el('div', 'sicon');
    badge.style.background = color;
    badge.appendChild(icon(iconName));
    var line = add(el('div', 'srow'), badge, add(el('div', 'grow'), el('div', 'stitle', title), sub ? el('div', 'muted wrap', sub) : null), end);
    if (action) line.onclick = action;
    return line;
  }
  function toggle(on) { return el('div', on ? 'switch on' : 'switch'); }
  function segmented(value, options, change) {
    var box = el('div', 'segments');
    options.forEach(function (o) {
      box.appendChild(button(o[0] === value ? 'on' : '', o[1], function () {
        change(o[0]);
        store('me', me);
        identify('identity');
        applyTheme();
        render();
      }));
    });
    return box;
  }
  function chevron() { var i = icon('right'); i.setAttribute('class', 'ic chev'); return i; }

  function nameSheet() {
    sheet(function (panel, close) {
      var input = el('input');
      input.value = me.name;
      input.maxLength = 30;
      add(panel, el('h2', '', t('yourName')), input, button('btn wide', t('save'), function () {
        var v = input.value.replace(/\|/g, '').trim();
        if (!v) return;
        me.name = v;
        store('me', me);
        identify('identity');
        window.Net.connect();
        close();
        toast(t('saved'));
        render();
      }));
    });
  }

  // A small square picture, sent to contacts in one encrypted message.
  function squarePhoto(file, done) {
    var reader = new FileReader();
    reader.onerror = function () { toast(t('photoFail')); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = reader.onerror;
      img.onload = function () {
        var size = 192, quality = 0.8, data, side = Math.min(img.width, img.height);
        do {
          var canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          var paint = canvas.getContext('2d');
          paint.fillStyle = '#fff';
          paint.fillRect(0, 0, size, size);
          paint.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
          data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
          if (quality > 0.5) quality -= 0.1; else size = Math.round(size * 0.8);
        } while (data.length > 13000 && size > 64);
        done(data);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  function setPhoto(data) {
    me.photo = data;
    me.photoAt = Date.now();
    store('me', me);
    Object.keys(chats).forEach(function (k) { if (chats[k].messages.length) window.Msg.sharePhoto(k); });
    toast(t('saved'));
    render();
  }
  function pickMyPhoto() {
    if (!window.Android) { toast(t('noApp')); return; }
    var old = $('mephoto');
    if (old) old.parentNode.removeChild(old);
    var input = el('input', 'hidden');
    input.type = 'file';
    input.accept = 'image/*';
    input.id = 'mephoto';
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.parentNode.removeChild(input);
      if (file) squarePhoto(file, setPhoto);
    };
    document.body.appendChild(input);
    input.click();
  }
  function photoSheet() {
    if (!me.photo) { pickMyPhoto(); return; }
    sheet(function (panel, close) {
      function item(iconName, label, cls, handler) {
        var line = add(el('button', 'choice ' + cls), icon(iconName), el('span', '', label));
        line.onclick = function () { close(); handler(); };
        panel.appendChild(line);
      }
      item('image', t('choosePhoto'), '', pickMyPhoto);
      item('trash', t('removePhoto'), 'danger', function () { setPhoto(''); });
    });
  }

  function internetSheet() {
    sheet(function (panel, close) {
      var config = window.Net.config();
      var url = el('input');
      url.placeholder = t('server');
      url.value = config.url;
      var key = el('input');
      key.placeholder = t('accessKey');
      key.type = 'password';
      key.value = config.key;
      add(panel, el('h2', '', t('internet')), url, key, button('btn wide', t('connectNet'), function () {
        window.Net.configure(url.value, key.value);
        close();
        render();
      }));
    });
  }

  function share() {
    var site = window.Net.server();
    native('share', t('shareText') + ' ' + me.id + (site ? '\n' + site : ''));
  }

  var VERSION = '0.19';
  // the name in two colours, in the language of the app
  function appWord() {
    var en = me.lang === 'en';
    return add(el('span', 'word'), el('b', '', en ? 'Kotha' : 'কথা'), document.createTextNode(en ? 'jal' : 'জাল'));
  }
  function aboutSheet() {
    sheet(function (panel, close) {
      add(panel, add(el('div', 'about'), logo(), appWord(), el('p', 'muted', t('version') + ' ' + VERSION), el('p', '', t('aboutText')),
        el('p', 'muted', t('encrypted')), el('p', 'maker', t('madeBy')), button('btn wide', t('done'), close)));
    });
  }

  var screens = {
    home: function (page) {
      var word = add(el('div', 'wordmark'), appWord(), logo());
      add(page, window.Manage.selecting() ? window.Manage.bar() : header(word, iconButton('round', 'compose', t('newChat'), newChatSheet)),
        add(el('div', 'body'), el('h3', '', t('recent')), window.Manage.list('', false)));
    },
    chats: function (page) {
      var search = el('input', 'search');
      search.placeholder = t('search');
      var list = window.Manage.list('', true);
      var body = el('div', 'body');
      search.oninput = function () {
        var next = window.Manage.list(search.value.toLowerCase(), true);
        body.replaceChild(next, list);
        list = next;
      };
      var badge = el('div', 'sicon');
      badge.style.background = 'var(--teal)';
      badge.appendChild(icon('compose'));
      var start = add(el('div', 'newchat'), badge, add(el('div', 'grow'), el('div', 'stitle', t('newChat')), el('div', 'muted', t('newChatHelp'))), chevron());
      start.onclick = newChatSheet;
      add(body, search, start, window.Manage.chips(), list);
      add(page, window.Manage.selecting() ? window.Manage.bar() : header(el('h1', '', t('chats')), iconButton('round', 'compose', t('newChat'), newChatSheet)), body);
    },
    calls: function (page) {
      add(page, header(el('h1', '', t('calls'))), add(el('div', 'body'), window.Manage.calls()));
    },
    nearby: function (page) {
      var body = el('div', 'body');
      add(body, button('btn wide', searching ? t('stop') : t('find'), function () {
        if (searching) native('endSearch');
        else native('start');
      }), el('p', 'muted', searching ? t('searching') : t('off')));
      if (Object.keys(peers).some(function (k) { return peers[k].state === 'connected' || peers[k].state === 'relay'; })) {
        body.appendChild(button('btn ghost wide', t('disconnect'), function () { native('stop'); }));
      }
      Object.keys(peers).forEach(function (key) {
        var p = peers[key];
        var label = p.state === 'connected' ? t('open') : p.state === 'relay' ? t('pair') : p.state === 'connecting' ? t('connecting') : t('connect');
        var b = button('btn ghost', label, function () {
          if (p.state === 'connected') { openChat(p.id); return; }
          if (p.state === 'relay') { native('pair', key); return; }
          if (native('connect', key)) { p.state = 'connecting'; render(); }
        });
        b.disabled = p.state === 'connecting';
        body.appendChild(row(p.name, p.state === 'connected' ? t('online') : p.state === 'relay' ? t('relayPeer') : p.id, b, null, p.state === 'connected', chats[p.id] && chats[p.id].photo));
      });
      add(page, header(el('h1', '', t('nearby'))), body);
    },
    settings: function (page) {
      var big = avatar(me.name, false, me.photo);
      big.className += ' huge';
      var cam = el('span', 'cam');
      cam.appendChild(icon('camera'));
      big.appendChild(cam);
      big.onclick = photoSheet;
      big.setAttribute('role', 'button');
      big.setAttribute('aria-label', t('profilePhoto'));
      var profile = add(el('div', 'hero'), big, el('div', 'who', me.name), el('div', 'muted', me.id),
        add(el('div', 'actions'), action('camera', t('profilePhoto'), photoSheet), action('edit', t('yourName'), nameSheet), action('share', t('copyShare'), share)));
      var sound = load('sound', true);
      add(page, header(el('h1', '', t('settings'))), add(el('div', 'body'), profile,
        group(t('secConnect'), [
          !window.WEB && setting('link', '#0a84ff', t('auto'), t('autoHelp'), toggle(prefs.auto), function () { prefs.auto = !prefs.auto; native('auto', prefs.auto); render(); }),
          !window.WEB && setting('relay', '#8e44ec', t('relayMode'), t('relayHelp'), toggle(prefs.relay), function () { prefs.relay = !prefs.relay; native('relayMode', prefs.relay); render(); }),
          !window.WEB && window.Android && window.Android.battery &&
            setting('bell', '#2ebd6b', t('background'), t('backgroundHelp'), chevron(), function () { window.Android.battery(); }),
          !window.WEB && window.Android && window.Android.noticeSettings &&
            setting('bellOff', '#64748b', t('hideNotice'), t('hideNoticeHelp'), chevron(), function () {
              ask(t('hideNoticeSteps'), t('openSettings')).then(function (yes) { if (yes) window.Android.noticeSettings(); });
            }),
          setting('globe', '#12b8a6', t('internet'), window.Net.ready() ? t('netOn') : t('netOff'), chevron(), internetSheet)
        ]),
        group(t('secLook'), [
          setting('moon', '#5856d6', t('theme'), '', segmented(me.theme, [['system', t('system')], ['light', t('light')], ['dark', t('dark')]], function (v) { me.theme = v; })),
          setting('globe', '#ff9500', t('language'), '', segmented(me.lang, [['bn', 'বাংলা'], ['en', 'English']], function (v) { me.lang = v; })),
          setting('bell', '#ff375f', t('sounds'), t('soundsHelp'), toggle(sound), function () { store('sound', !sound); render(); }),
          setting('user', '#2ebd6b', t('showSeen'), t('showSeenHelp'), toggle(load('showSeen', true)), function () {
            store('showSeen', !load('showSeen', true));
            window.Net.announce();
            render();
          }),
          setting('block', '#64748b', t('blockedList'), String(window.Manage.blockedIds().length), chevron(), window.Manage.blockedSheet)
        ]),
        group(t('secData'), [
          window.WEB && setting('share', '#12b8a6', t('getApp'), 'Kothajal.apk', chevron(), function () { location.href = 'Kothajal.apk'; }),
          setting('user', '#64748b', t('id'), me.id, chevron(), share),
          setting('lock', '#2ebd6b', t('about'), '', chevron(), aboutSheet),
          setting('trash', '#e5484d', t('clear'), '', chevron(), function () {
            ask(t('confirmClear'), t('yesDelete'), true).then(function (sure) {
              if (!sure) return;
              chats = {};
              saveChats();
              window.Msg.clearAll();
              toast(t('saved'));
              render();
            });
          })
        ])));
    }
  };

  function action(iconName, label, handler) {
    return add(el('div', 'action'), iconButton('round', iconName, label, handler), el('div', '', label));
  }

  // ---- contact profile ----
  function renderProfile(view) {
    var id = profileId, chat = chats[id], online = !!endpointOf(id);
    var big = avatar(chatName(chat), isOnline(id), chat.photo);
    big.className += ' huge';
    if (chat.photo) big.onclick = function () { window.Chat.view('data:image/jpeg;base64,' + chat.photo); };
    var reach = online || window.Net.ready() || !!(window.Android && window.Android.reach);
    var audio = action('phone', t('call'), function () { window.Chat.call(id, false); });
    var video = action('video', t('video'), function () { window.Chat.call(id, true); });
    audio.firstChild.disabled = video.firstChild.disabled = !reach;
    var code = el('div', 'safety', '…');
    window.Net.safetyCode(id).then(function (value) { code.textContent = value || t('noKey'); });
    var voices = chat.messages.filter(function (m) { return m.audio && !m.deleted; }).length;
    var messages = chat.messages.filter(function (m) { return !m.call && !m.deleted; }).length;
    function info(iconName, color, title, value) { return setting(iconName, color, title, value); }
    var page = el('div', 'page');
    add(page, header(add(el('div', 'headline'), iconButton('round plain', 'back', 'Back', window.handleBack), el('h2', '', t('profile')))),
      add(el('div', 'body'),
        add(el('div', 'hero'), big, el('div', 'who', chatName(chat)), el('div', 'muted', chat.nick ? chat.name + ' · ' + id : id),
          add(el('div', 'actions'), action('chats', t('message'), function () { openChat(id); }), audio, video,
            action('edit', t('nickname'), function () {
              sheet(function (panel, close) {
                var input = el('input');
                input.value = chat.nick || '';
                input.placeholder = chat.name;
                input.maxLength = 30;
                add(panel, el('h2', '', t('nickname')), input, button('btn wide', t('save'), function () {
                  chat.nick = input.value.trim();
                  saveChats();
                  close();
                  render();
                }));
              });
            }))),
        group(t('searchChat'), [setting('search', '#0a84ff', t('searchChat'), '', chevron(), function () { window.Manage.search(id); })]),
        group(t('chatTheme'), [setting('moon', '#e0489a', t('chatTheme'), t('themeLocal'), chevron(), function () { window.Chat.themeSheet(id); })]),
        group(t('about'), [
          info('nearby', '#0a84ff', t('status'), statusOf(id)),
          info('link', '#8e44ec', window.Msg.paired(id) ? t('paired') : t('notPaired'), ''),
          info('chats', '#12b8a6', t('messagesCount'), String(messages)),
          info('mic', '#ff9500', t('voiceCount'), String(voices)),
          info('info', '#64748b', t('firstChat'), chat.messages.length ? dateText(chat.messages[0].time) : '—')
        ]),
        group(t('safety'), [setting('lock', '#2ebd6b', t('encrypted'), t('safetyHelp')), code]),
        button('btn ghost wide', t(chat.blocked ? 'unblock' : 'block'), function () { window.Manage.block([id], !chat.blocked); }),
        button('btn danger wide', t('forget'), function () {
          ask(t('confirmForget'), t('yesDelete'), true).then(function (sure) {
            if (!sure || !native('forget', id)) return;
            window.Msg.clearChat(chat);
            delete chats[id];
            saveChats();
            profileId = openId = null;
            render();
          });
        })));
    view.appendChild(page);
  }

  function render() {
    var view = $('view');
    var input = $('input');
    var draft = input ? input.value : null, focused = input && document.activeElement === input;
    var scroller = view.querySelector('.page, .msgs');
    var oldScroll = scroller ? { cls: scroller.className, top: scroller.scrollTop, end: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60 } : null;
    view.textContent = '';
    $('nav').textContent = '';
    if (profileId && chats[profileId]) {
      $('nav').className = 'hidden';
      if (chats[profileId].group) window.Groups.profile(view, profileId);
      else renderProfile(view);
    } else if (openId && chats[openId]) {
      $('nav').className = 'hidden';
      window.Chat.render(view, openId, draft, focused, oldScroll);
      return;
    } else {
      $('nav').className = '';
      var page = el('div', 'page');
      screens[tab](page);
      view.appendChild(page);
    }
    var now = view.querySelector('.page');
    if (now && oldScroll && oldScroll.cls === 'page') now.scrollTop = oldScroll.top;
    (window.WEB ? ['home', 'chats', 'calls', 'settings'] : ['home', 'chats', 'calls', 'nearby', 'settings']).forEach(function (name) {
      var b = button(tab === name ? 'on' : '', t(name), function () { tab = name; window.Manage.reset(); render(); });
      b.insertBefore(add(el('span', 'pill'), icon(name === 'calls' ? 'phone' : name)), b.firstChild);
      $('nav').appendChild(b);
    });
  }

  // do not redraw a form while the user is typing in it
  function refresh() {
    var active = document.activeElement;
    var typing = active && active.tagName === 'INPUT' && active.id !== 'input';
    if (openId && !profileId || !typing) render();
  }

  function openChat(deviceId) {
    var endpoint = endpointOf(deviceId);
    if (!chats[deviceId] && endpoint) chatFor(peers[endpoint]);
    openId = deviceId;
    profileId = null;
    chats[deviceId].unread = 0;
    delete chats[deviceId].marked;
    window.Manage.reset();
    saveChats();
    window.Chat.reset();
    render();
    window.Net.ask();
    clearNotice(deviceId);
    if (chats[deviceId].group) return;
    if (chats[deviceId].messages.length) window.Msg.sharePhoto(deviceId);
    // connect to the phone quietly if it is nearby
    if (!endpoint && window.Android && window.Android.reach) window.Android.reach(deviceId, false, true);
  }

  function clearNotice(id) {
    if (window.Android && window.Android.clearNotice) window.Android.clearNotice(id);
  }

  // A message notification was tapped: show exactly that conversation.
  function jumpTo(id) {
    if (!chats[id]) return;
    closeSheet();
    window.Chat.back();   // closes an open photo
    if (openId !== id) $('view').textContent = '';   // the typed draft belongs to the other chat
    openChat(id);
  }

  // Answer and reject are pushed upwards, so a touch in a pocket does neither.
  function swiper(iconName, label, cls, action) {
    var knob = iconButton('big ' + cls, iconName, label, null);
    var box = add(el('div', 'control swiper'), add(el('div', 'arrows'), el('i'), el('i'), el('i')), knob, el('div', '', label), el('small', '', t('swipeUp')));
    var from = null, moved = 0;
    function begin(y) { from = y; moved = 0; box.className = 'control swiper held'; }
    function drag(y) {
      if (from === null) return;
      moved = Math.max(0, from - y);
      knob.style.transform = 'translateY(' + -Math.min(moved, 110) + 'px)';
    }
    function release() {
      if (from === null) return;
      from = null;
      knob.style.transform = '';
      box.className = 'control swiper';
      if (moved > 70) action();
    }
    knob.addEventListener('touchstart', function (e) { begin(e.touches[0].clientY); }, { passive: true });
    knob.addEventListener('touchmove', function (e) { e.preventDefault(); drag(e.touches[0].clientY); });
    knob.addEventListener('touchend', release);
    knob.addEventListener('touchcancel', function () { moved = 0; release(); });
    knob.addEventListener('mousedown', function (e) {
      begin(e.clientY);
      function move(ev) { drag(ev.clientY); }
      function up() { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); release(); }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
    knob.onclick = function (e) { if (e.detail === 0) action(); };   // keyboard and screen readers
    return box;
  }

  // ---- native voice call screen ----
  function showCall() {
    clearInterval(clock);
    var screen = $('call');
    screen.textContent = '';
    if (call.state === 'idle') { screen.className = 'hidden'; return; }
    screen.className = call.state;
    var status = el('div', 'status', call.state === 'incoming' ? t('incoming') : call.state === 'outgoing' ? t(call.ringing ? 'ringing' : 'calling') : '0:00');
    var known = Object.keys(chats).filter(function (k) { return chats[k].photo && (chats[k].name === call.name || chatName(chats[k]) === call.name); })[0];
    var face = add(el('div', 'face'), avatar(call.name || '?', false, known && chats[known].photo));
    var controls = el('div', 'controls');
    function control(iconName, label, cls, handler) {
      controls.appendChild(add(el('div', 'control'), iconButton('big ' + cls, iconName, label, handler), el('div', '', label)));
    }
    var hangUp = function () { native('endCall'); };
    if (call.state === 'incoming') {
      controls.className += ' swipes';
      controls.appendChild(swiper('phone', t('reject'), 'red down', hangUp));
      controls.appendChild(swiper('phone', t('accept'), 'green', function () { native('acceptCall'); }));
    } else {
      if (call.state === 'active') control(call.muted ? 'micOff' : 'mic', t(call.muted ? 'muted' : 'mute'), call.muted ? 'active' : '', function () { native('mute', !call.muted); });
      control('phone', t('end'), 'red down', hangUp);
      if (call.state === 'active') {
        control('speaker', t('speaker'), call.speaker ? 'active' : '', function () { native('speaker', !call.speaker); });
        var tick = function () { status.textContent = duration(Math.max(0, Math.floor((Date.now() - call.since) / 1000))); };
        tick();
        clock = setInterval(tick, 1000);
      }
    }
    add(screen, el('div', 'brand', t('appName')), face, el('div', 'who', call.name), status, controls);
  }

  function showDialog() {
    var r = requests[0];
    if (!r) { $('dialog').className = 'overlay hidden'; return; }
    $('dialog').className = 'overlay';
    $('dTitle').textContent = t('request');
    $('dText').textContent = r.name + ' — ' + t('compare');
    $('dCode').textContent = r.code;
    $('dYes').textContent = t('accept');
    $('dNo').textContent = t('reject');
    function reply(accept) {
      requests.shift();
      native('answer', r.endpoint, accept);
      showDialog();
    }
    $('dYes').onclick = function () { reply(true); };
    $('dNo').onclick = function () { reply(false); };
  }

  function setPeer(e, state) { peers[e.endpoint] = { id: e.id, name: e.name, state: state }; }
  function dropRequest(endpoint) {
    requests = requests.filter(function (r) { return r.endpoint !== endpoint; });
    showDialog();
  }
  function identify(method) {
    if (window.Android) window.Android[method](me.id, me.name, me.lang);
  }

  window.onNative = function (e) {
    var peer = peers[e.endpoint];
    switch (e.type) {
      case 'state':
        searching = e.searching;
        prefs.auto = e.auto === true;
        prefs.relay = !!e.relay;
        peers = {};
        requests = [];
        e.peers.forEach(function (p) {
          peers[p.endpoint] = { id: p.id, name: p.name, state: p.state };
          if ((p.state === 'connecting' || p.state === 'verify') && p.code) requests.push(p);
          if (p.state === 'connected') { chatFor(p); window.Msg.hello(p.id); }
        });
        showDialog();
        break;
      case 'night': nightMode = e.on; applyTheme(); return;
      case 'visible':
        shown = e.on;
        window.Net.announce();
        window.Manage.visible(shown);
        if (!shown) return;
        window.Net.ask();
        if (openId && !profileId && chats[openId]) {
          chats[openId].unread = 0;
          saveChats();
          clearNotice(openId);
        }
        break;
      case 'openchat': jumpTo(e.id); return;
      case 'reply':   // typed into a notification
        if (chats[e.id]) {
          chats[e.id].unread = 0;
          window.Msg.sendText(e.id, String(e.text).slice(0, 2000));
          window.Msg.readUp(e.id);
        }
        return;
      case 'started': searching = true; break;
      case 'searchEnded':
        searching = false;
        Object.keys(peers).forEach(function (k) { if (peers[k].state === 'found') delete peers[k]; });
        break;
      case 'stopped': searching = false; peers = {}; requests = []; showDialog(); break;
      case 'found':
        Object.keys(peers).forEach(function (k) {
          if (k !== e.endpoint && peers[k].id === e.id && peers[k].state === 'found') delete peers[k];
        });
        if (!peer) setPeer(e, 'found');
        break;
      case 'request': setPeer(e, 'connecting'); requests.push(e); showDialog(); break;
      case 'lost': delete peers[e.endpoint]; break;
      case 'relay': setPeer(e, 'relay'); window.Msg.flush(); break;
      case 'connected':
        setPeer(e, 'connected');
        chatFor(e);
        saveChats();
        dropRequest(e.endpoint);
        window.Msg.hello(e.id);
        break;
      case 'connectFailed':
        if (peer) peer.state = 'found';
        dropRequest(e.endpoint);
        if (!e.quiet) toast(t('connectFailed'));
        break;
      case 'disconnected': delete peers[e.endpoint]; dropRequest(e.endpoint); break;
      case 'message': window.Msg.fromMesh(e); return;
      case 'net': window.Net.onServer(e.data); return;
      case 'netclosed': window.Net.closed(); return;
      case 'media': if (!window.Chat.media(e.ok)) window.Rtc.media(e.ok); return;
      case 'rtc':
        var data;
        try { data = JSON.parse(e.data); } catch (err) { return; }
        if (data.k !== 'key' && window.Manage.blocked(e.from)) return;
        if (data.k === 'key') { window.Net.learn({ id: e.from, pub: data.pub, name: e.name }); window.Msg.flush(); }
        else if (data.k === 'typing') window.Chat.typing(e.from, data.what);
        else window.Rtc.signal(e.from, data, 0, 'near');
        return;
      case 'status': window.Msg.status(e); break;
      case 'call':
        if (e.state === 'incoming' && (window.Rtc.busy() || window.Manage.blocked(e.id))) { native('endCall'); return; }
        if (window.Rtc.busy()) return;
        if ((call.state === 'idle') !== (e.state === 'idle') && window.Android) window.Android.callScreen(e.state !== 'idle');
        call = e;
        showCall();
        break;
      case 'calllog': logCall(e); return;
      case 'photosaved': toast(t(e.ok ? 'saved2' : 'netFailed')); return;
      case 'reached': window.Chat.call(e.id, e.video); break;
      case 'error': toast(t(e.code) + (e.detail ? ' (' + e.detail + ')' : '')); break;
    }
    refresh();
  };

  function logCall(e) {
    var who = chatFor({ id: e.peer, name: e.name });
    who.messages.push({ id: 'call-' + e.at, mine: e.mine, time: e.at, status: 'sent', text: '',
      call: { answered: e.answered, seconds: e.seconds, video: e.video } });
    if (!e.mine && !e.answered && openId !== e.peer) who.unread++;
    saveChats();
    refresh();
  }

  window.handleBack = function () {
    if (call.state !== 'idle' || window.Rtc.busy()) return true;   // leave a call with its red button
    if (window.Manage.closeNotice()) return true;
    if (asking.length) { asking[asking.length - 1](false); return true; }
    if ($('sheet').className !== 'hidden') { closeSheet(); return true; }
    if (window.Chat.back()) return true;
    if (!openId && !profileId && window.Manage.back()) return true;
    if (profileId) { profileId = null; render(); return true; }
    if (openId) { openId = null; window.Chat.reset(); render(); return true; }
    if (tab !== 'home') { tab = 'home'; render(); return true; }
    return false;
  };

  window.App = {
    ui: { header: header, group: group, setting: setting, chevron: chevron, action: action },
    row: row, logo: logo, appWord: appWord, swiper: swiper, openChat: openChat, listTime: listTime,
    ask: ask, isOnline: isOnline, statusOf: statusOf, refresh: refresh, visible: visible, dayLabel: dayLabel, ticks: ticks, jumpTo: jumpTo, me: me, t: t, el: el, add: add, button: button, icon: icon, avatar: avatar, iconButton: iconButton, byId: $, toast: toast,
    load: load, store: store, duration: duration, clockText: clockText, dateText: dateText, preview: preview, previewKind: previewKind, snippet: snippet, sheet: sheet, closeSheet: closeSheet,
    native: native, endpointOf: endpointOf, chatFor: chatFor, chatName: chatName, logCall: logCall, render: refresh, saveChats: saveChats,
    chats: function () { return chats; },
    openId: function () { return profileId ? null : openId; },
    showProfile: function (id) { profileId = id; render(); },
    nativeBusy: function () { return call.state !== 'idle'; }
  };

  // the other scripts load after this one and need window.App
  window.startApp = function () {
    applyTheme();
    render();
    identify('ready');
    window.Manage.syncBlocked();
    window.Net.connect();
  };
})();
