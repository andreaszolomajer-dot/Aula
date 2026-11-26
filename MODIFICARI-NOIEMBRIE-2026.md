# Modificări Aula — 26 noiembrie 2026

## Fișiere schimbate
- `app/room/[room]/page.jsx`: ecran de intrare obligatoriu (nume + limbă), deblocarea sunetului pe telefon, butonul „Apasă ca să auzi”.
- `app/api/token/route.js`: numele afișat include limba („Maria · HU”), iar limba și rolul de gazdă sunt trecute în datele participantului.
- `app/api/host/route.js`: „Închide toate microfoanele” nu mai închide niciodată microfonul celui care apasă butonul, al gazdei sau al co-gazdelor.
- `app/components/LivePresentation.jsx`: prezentarea se poate micșora în colț și se reia de unde ai rămas; mesajele din chat apar peste prezentare; butonul de microfon e în bara prezentării; tasta Esc doar micșorează, nu mai oprește prezentarea.
- `app/components/MicWatch.jsx` (nou): avertizare permanentă când ai microfonul închis, cu buton de pornire.
- `app/components/Recording.jsx`: varianta „doar sunet” e recomandată, iar varianta video consumă mult mai puțin calculatorul.
- `app/components/HostControls.jsx`: numărul de participanți pe fiecare limbă.
- `app/components/Captions.jsx`: subtitrarea pornește în limba aleasă la intrare.
- `app/components/BreakoutRooms.jsx`: numele și limba se păstrează la mutarea între camere.
- `lib/meetingLangs.js` (nou), `lib/i18n.js`, `app/globals.css`.

Nu e nevoie de chei noi și nici de modificări în Supabase.
