// Replies people's mail apps wrote, for test/ticket-email.test.mjs. Each quote's header, wrapping and marks are
// as published in the test emails of open source reply parsers (LICENSES/MIT-email-replies.txt); `from` is the
// file there. Only the people, the addresses and the words were swapped for test ones: Yoke wrote, Pat replies.
// `app` is the mail app that writes a header in that form.
//
// A new case goes here only from an email somebody really sent, with its names swapped the same way.

const crisp = "crisp-oss/email-reply-parser test/fixtures/";

export const REPLIES = [
  {
    app: "Gmail", language: "English", from: `${crisp}zapier/email_gmail.txt`,
    text: "It works now, thanks.\n\n\n\nOn Wed, May 18, 2016 at 11:10 PM Yoke <hello@yoke.is>\nwrote:\n\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Gmail, the address cut in two", language: "English", from: `${crisp}email_gmail_split_line_from.txt`,
    text: "It works now, thanks.\n\nOn Mon, Aug 26, 2019 at 4:37 PM Yoke <\nhello@yoke.is> wrote:\n\n> Try\n> the new build.\n>",
    typed: "It works now, thanks.",
  },
  {
    app: "Gmail", language: "German", from: `${crisp}email_gmail_split_line_from_german.txt`,
    text: "Jetzt geht es, danke.\n\nAm Fr., 28. Nov. 2025 um 15:57 Uhr schrieb Yoke <\nhello@yoke.is>:\n\n> Try\n> the new build.\n>",
    typed: "Jetzt geht es, danke.",
  },
  {
    app: "Google Inbox", language: "German", from: `${crisp}discourse/emails/embedded_email_german_4.txt`,
    text: "\nJetzt geht es, danke.\n\nYoke <hello@yoke.is> schrieb am Fr., 28.\nApr. 2017 um 11:53 Uhr:\n\n> Try\n\n> the new build.\n",
    typed: "Jetzt geht es, danke.",
  },
  {
    app: "Gmail", language: "French", from: `${crisp}email_fr_multiline.txt`,
    text: "Ça marche, merci.\n\nLe lun. 15 nov. 2021 à 19:42, Yoke <hello@yoke.is>\na écrit :\n\nTry the new build.",
    typed: "Ça marche, merci.",
  },
  {
    app: "Gmail on Android", language: "French", from: `${crisp}discourse/emails/embedded_email_french_1.txt`,
    text: "Ça marche, merci.\nLe 4 janv. 2016 19:03, \"Yoke\"\n<hello@yoke.is>\na écrit :\n\n> Try the new build.\n>\n",
    typed: "Ça marche, merci.",
  },
  {
    app: "Apple Mail", language: "English", from: `${crisp}discourse/emails/embedded_email_6.txt`,
    text: "On this day\n\nI wrote something\n\nwhich was very interesting.\n\nOn 28 Jan 2016, at 19:04, Yoke wrote:\n\n> Try the new build.\n",
    typed: "On this day\n\nI wrote something\n\nwhich was very interesting.",
  },
  {
    app: "Apple Mail, its header inside the quote", language: "English", from: `${crisp}email_20.txt`,
    text: "On Thursday.\n\n> On May 17, 2017, at 01:42 PM, Yoke <hello@yoke.is> wrote:\n>\n> Try the new build.",
    typed: "On Thursday.",
  },
  {
    app: "Apple Mail", language: "German", from: `${crisp}discourse/emails/complete_german_quote_at_end.txt`,
    text: "Hallo Yoke,\n\njetzt geht es.\n\nViele Grüße\nPat\n\nAm 13.05.2026 um 09:05 schrieb Yoke:\n> Try the new build.\n> Then tell us.\n",
    typed: "Hallo Yoke,\n\njetzt geht es.\n\nViele Grüße\nPat",
  },
  {
    app: "Apple Mail, the reply below the quote", language: "German", from: `${crisp}discourse/emails/reply_after_selected_german_quote.txt`,
    text: "Hallo Yoke,\n\nAm 13.05.2026 um 09:05 schrieb Yoke:\n> Which Mac?\n\nEin Mac mini.\n\nViele Grüße\nPat\n",
    typed: "Hallo Yoke,\n\nEin Mac mini.\n\nViele Grüße\nPat",
  },
  {
    app: "Apple Mail", language: "French", from: `${crisp}email_french_2.txt`,
    text: "Ça marche, merci.\n\n> Le 29 avr. 2025 à 11:11, Yoke <hello@yoke.is> a écrit :\n> Try\n> it.\n\n\n",
    typed: "Ça marche, merci.",
  },
  {
    // The iPad's own last line stays: no rule knows it in Norwegian, and it is better kept than typed words lost.
    app: "Mail on an iPad, through Exchange", language: "Norwegian", from: `${crisp}discourse/emails/embedded_email_norwegian.txt`,
    text: "Thanx :-)\n\nSendt fra min iPad\n\nDen 15. jun. 2016 kl. 20.42 skrev Yoke <hello@yoke.is<mailto:hello@yoke.is>>:\n\n        Try the new build.\n",
    typed: "Thanx :-)\n\nSendt fra min iPad",
  },
  {
    app: "Outlook for Mac", language: "English", from: `${crisp}discourse/emails/email_headers_5.txt`,
    text: "Hi Yoke,\n\nIt works now.\n\nBest regards,\n\n//Pat\n\n\n\nFrom: Yoke <hello@yoke.is>\nReply-To: Yoke <reply+7.abcd@mail.yoke.is>\nDate: Wednesday, 5 April 2017 at 17:01\nTo: Pat <pat@example.com>\nSubject: Re: Crash on open\n\n\nTry the new build.\n",
    typed: "Hi Yoke,\n\nIt works now.\n\nBest regards,\n\n//Pat",
  },
  {
    app: "Outlook for Mac, links written out", language: "English", from: `${crisp}discourse/emails/email_headers_3.txt`,
    text: "It works now, thanks.\n\nFrom: Yoke <hello@yoke.is<mailto:hello@yoke.is>>\nReply-To: \"Yoke\" <reply+7.abcd@mail.yoke.is<mailto:reply+7.abcd@mail.yoke.is>>\nDate: Monday, February 8, 2016 11:44 AM\nTo: Pat <pat@example.com<mailto:pat@example.com>>\nSubject: Re: Crash on open\n\n\n        Try the new build.\n\n\n________________________________\nSee the ticket here<https://yoke.is/ticket>.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook for Windows", language: "English", from: `${crisp}email_outlook_split_line_from.txt`,
    text: "It works now, thanks.\n\nFrom: Yoke \n<hello@yoke.is> \nSent: Monday, August 26, 2019 4:37 PM\nTo: Pat <pat@example.com>\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook for Windows, bold marked with stars", language: "English", from: `${crisp}email_2_1.txt`,
    text: "It works now, thanks.\n\n\n ------------------------------\n\n*From:* Yoke [mailto:hello@yoke.is]\n*Sent:* Thursday, February 09, 2012 1:36 PM\n*To:* pat@example.com\n*Subject:* Re: Crash on open\n\n\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook for Windows", language: "German", from: `${crisp}email_german_2.txt`,
    text: "Jetzt geht es, danke.\n\nVon: Yoke <hello@yoke.is>\nGesendet: Donnerstag, 23. März 2023 17:11\nAn: Pat <pat@example.com>\nBetreff: AW: Crash on open\n\nTry the new build.\n",
    typed: "Jetzt geht es, danke.",
  },
  {
    app: "Outlook for Windows, plain text", language: "German", from: `${crisp}discourse/emails/embedded_email_german_3.txt`,
    text: "Jetzt geht es, danke.\n\n\n-----Ursprüngliche Nachricht-----\nVon: Yoke <hello@yoke.is>\nGesendet: Don 11 Februar 2016 11:23\nAn: Pat <pat@example.com>\nBetreff: Re: Crash on open\n\nTry the new build.\n",
    typed: "Jetzt geht es, danke.",
  },
  {
    app: "Mail for Windows 10", language: "English", from: `${crisp}willdurand/email_w10_mail.txt`,
    text: "It works now, thanks.\nPat\n\nSent from Mail for Windows 10\n\nFrom: Yoke\nSent: April 9, 2020 2:02 PM\nTo: pat@example.com\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "It works now, thanks.\nPat",
  },
  {
    app: "Outlook on the web", language: "English", from: `${crisp}discourse/emails/email_headers_2.txt`,
    text: "It works now, thanks.\n________________________________________\nFrom: Yoke <hello@yoke.is>\nSent: Thursday, 28 January 2016 8:16 p.m.\nTo: Pat\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook on the web, from msn.com", language: "English", from: `${crisp}email_msn.txt`,
    text: "It works now, thanks.\n________________________________\nFrom: Yoke <hello@yoke.is>\nSent: Wednesday, September 25, 2019 5:45 PM\nTo: pat@example.com <pat@example.com>\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook for iOS", language: "English", from: `${crisp}email_ios_outlook.txt`,
    text: "It works now, thanks.\n\nGet Outlook for iOS<https://aka.ms/o0ukef>\n________________________________\nFrom: Yoke <hello@yoke.is>\nSent: Thursday, September 26, 2019 11:35:12 AM\nTo: Pat <pat@example.com>\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "It works now, thanks.",
  },
  {
    app: "Outlook for iOS", language: "French", from: `${crisp}email_ios_outlook_fr.txt`,
    text: "Ça marche, merci.\n\nEnvoyé à partir de Outlook pour iOS<https://aka.ms/o0ukef>\n________________________________\nFrom: Yoke <hello@yoke.is>\nSent: Thursday, September 26, 2019 11:35:12 AM\nTo: Pat <pat@example.com>\nSubject: Re: Crash on open\n\nTry the new build.\n",
    typed: "Ça marche, merci.",
  },
];
