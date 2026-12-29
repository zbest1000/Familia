# Cards for Google Wallet and Apple Wallet

People can put the code of their emergency card on a card in the wallet of their phone. This is off until you have registered with Google, with Apple, or with both, and have put what they give you into the settings of the API. Until then no page mentions a wallet.

## What is on the card

- the name of the app
- the words "Emergency information"
- the person's code, as a QR code and as a link
- their first name, only if they tick a box for it

**Nothing about health is on it.** Google keeps every card on its servers, and Apple copies cards to iCloud. Whoever scans the code sees the person's emergency card on our own site, as with a printed code. When the person switches the code off or replaces it, the card in the wallet opens nothing. It stays on the phone until they delete it there.

We keep only a scrambled form of each code and can't show it a second time. So someone who already has a code needs a new one for the wallet, unless they have just made it on the page "Code for your card". The old one then stops working, also on paper. The page says this and asks first.

Our server never contacts Google or Apple about this. Google gets the card when the person opens the link to it, and Apple when the person's phone copies it to iCloud.

## Before you start

- **Ask a lawyer and Google one question first.** Google wants its permission, and another type of card (the "generic private pass"), for cards with sensitive data such as health data. Our card has none, but its title is "Emergency information" and its link leads to a page with health data. Ask Google's support in the Google Pay & Wallet Console if an ordinary generic pass is allowed for this. Show them this page.
- The website must have its real address, with `https`. The address is in every card, so cards stop working if it changes. It is the first one in the setting `WEB_ORIGINS`.
- These steps are as of December 2026, from what we know and from summaries of the companies' pages. We couldn't open those pages while writing this. Names of buttons change, so also read what the pages say.

## Google Wallet

You need a Google account for the company. We know of no fee.

1. Open <https://pay.google.com/business/console> and sign in. Enter the public name of the business and agree to the terms.
2. Choose **Google Wallet API** and ask for access to it. Your **issuer ID** is shown there: a long number, such as 3388000000012345678. Write it down.
3. Open <https://console.cloud.google.com>, make a project, look for **Google Wallet API** and enable it.
4. In the same project go to **IAM & Admin**, then **Service Accounts**. Create one with the name `wallet`. It needs no role in the project.
5. Open that service account, then **Keys**, **Add key**, **Create new key**, **JSON**. A file is downloaded. Whoever has it can make cards in your name, so treat it like a password.
6. Go back to the first console, to **Users**. Invite the email address of the service account (it ends with `iam.gserviceaccount.com`) as **Developer**.
7. Put the two settings below into the API and restart it.
8. New accounts are in a demo mode: only people with a role in that console, or on its list of test accounts, can save a card, and its title begins with "[TEST ONLY]". Add your own Google account to the test accounts and try it.
9. When it works, ask for **publishing access** in the same console. Google wants the business profile filled in and pictures of the card, and reviews it. Before that, do not offer it to others.

| Setting                             |                                            |
| ----------------------------------- | ------------------------------------------ |
| `GOOGLE_WALLET_ISSUER_ID`           | the number from step 2                     |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_KEY` | the file from step 5, in base64: see below |

Saving the first card also makes its "class" at Google, with the ID `<issuer ID>.emergency`. You don't have to make one yourself.

## Apple Wallet

You need a membership of the Apple Developer Program, which costs 99 US dollars a year. As a company you also need a D-U-N-S number, which can take some days.

1. Join at <https://developer.apple.com/programs>. Your **team ID** is on the page **Membership details**: ten letters and digits.
2. Go to **Certificates, Identifiers & Profiles**, then **Identifiers**, **+**, **Pass Type IDs**. Give it a description and an ID that begins with `pass.`, such as `pass.com.example.emergency`. It can't be changed later.
3. Make a key and a request for a certificate, on a computer of yours:

   ```bash
   openssl req -newkey rsa:2048 -nodes -keyout pass.key -out pass.csr -subj "/CN=Wallet cards"
   ```

   `pass.key` never leaves your side. Whoever has it can make cards in your name.

4. Open the identifier from step 2, choose **Create Certificate**, and upload `pass.csr`. Download the result, `pass.cer`.
5. Download Apple's own certificate "Worldwide Developer Relations - G4" from <https://www.apple.com/certificateauthority>. It must be the one that issued yours, which for this kind is G4 today.
6. Turn both into the usual form:

   ```bash
   openssl x509 -inform DER -in pass.cer -out pass.pem
   openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr.pem
   ```

7. Put the five settings below into the API and restart it. Then try it on an iPhone, in Safari.

| Setting                         |                                        |
| ------------------------------- | -------------------------------------- |
| `APPLE_WALLET_PASS_TYPE_ID`     | the ID from step 2                     |
| `APPLE_WALLET_TEAM_ID`          | the ten letters and digits from step 1 |
| `APPLE_WALLET_CERTIFICATE`      | `pass.pem`, in base64                  |
| `APPLE_WALLET_KEY`              | `pass.key`, in base64                  |
| `APPLE_WALLET_WWDR_CERTIFICATE` | `wwdr.pem`, in base64                  |

**The certificate runs out after about a year.** From that day the page no longer offers Apple Wallet. Cards that are already in a wallet stay. Put a reminder in your calendar a month before, and repeat steps 3 to 7 with the same identifier.

## Putting a file into a setting

A setting has one line, so write the file in base64:

```bash
base64 -w0 pass.key          # Linux
base64 -i pass.key           # Mac
```

`GOOGLE_WALLET_SERVICE_ACCOUNT_KEY` and `APPLE_WALLET_KEY` are secrets. Keep them where the other secrets are, never in the code or in a message. With `docker-compose.app.yml`, `export` them like the other settings listed at its top, or write them into a file `.env` next to it, one `NAME=value` in each line, and start it again. Git ignores that file. On Kubernetes, add all of these to your secret backend and to `familia-secrets` in `deploy/k8s/02-external-secrets.yaml`. They are not in that file yet, because a secret that is missing there stops all of the others.

The API checks the settings at its start. If one is missing or wrong, that wallet is not offered, and the log has the name of the setting and never what is in it: `a wallet card is not offered: check APPLE_WALLET_KEY`. It also checks that the key fits the certificate, that the certificate is for that ID and team, and that Apple's certificate issued it.

If a key was seen by someone else, delete it in Google's console, or revoke the certificate at Apple, and make a new one.

## Not tried, and not built

- **Nobody has saved a real card yet.** The tests use made-up keys. They check the signatures and everything that is in the cards, but not what Google and Apple say to them. Try both on a real phone before others use them.
- Google and Apple want their own official buttons ("Add to Google Wallet", "Add to Apple Wallet") next to a link like this. The page has buttons of our own with the same words. Download the official ones after you have registered, and have them added.
- Someone who switches the code off keeps an empty card on the phone. We can't remove it or mark it there.
- The phone app has no wallet buttons. The website has them.
