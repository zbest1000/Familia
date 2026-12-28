# Connecting hospitals and laboratories

People can sign in at a hospital or a laboratory and let its records come into the app. This works with every system that offers "SMART on FHIR" for patients. No system is offered until you have registered with the company that runs it and put what they give you into the settings of the API. Until then the page says that no system can be connected yet.

## What works today

- Allergies, medications, conditions, vaccines, visits and laboratory results come in. Each is marked as not checked, and is left out of the doctor packet until the person says that it is right.
- If some records can't be read, the page says which kinds, with allergies first. This stays on the page until they come in.
- Laboratory results come in one by one, with the value, unit, range and flag as the lab wrote them. One without a value is counted as not read. The name of a panel, such as "Lipid panel", does not come in.
- **No hospital or laboratory is registered yet**, and this was tested only against a stand-in with made-up records.

## What you have to do for each company

This is as of December 2026. Ask each company for its current steps.

| Company                        | What we found                                                                                                                                                                                 | What to do                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Labcorp                        | No page where a developer can register alone for patients' results. One outside directory (apis.io) says that its FHIR service is given through its integration services, under an agreement. | Contact Labcorp. Ask for access to patients' own results over SMART on FHIR R4, with patient sign-in.  |
| Quest Diagnostics              | Its public papers describe a FHIR service of its Quanum system for doctors' offices, with a request form. They are from 2021 and 2022. We found none for the patient site MyQuest.            | Contact Quest and ask the same.                                                                        |
| Epic, which many hospitals use | Developers can register at <https://fhir.epic.com>. There is one ID for testing and another for real use.                                                                                     | Register an app for patients. Each hospital then has its own addresses, and needs its own entry below. |

Tell each of them:

- the app is a website that patients use themselves (a "standalone patient launch" with PKCE);
- people come back to `https://<address of the website>/records/connect/return`, which has to be registered exactly;
- it reads these, and writes nothing: `Patient`, `AllergyIntolerance`, `Condition`, `Medication`, `MedicationRequest`, `MedicationStatement`, `Immunization`, `Encounter`, and `Observation` of the category `laboratory`.

They give you a client ID, perhaps a client secret, and three addresses: of the FHIR server, for signing in ("authorize") and for tokens.

## The settings

For a system that you call `test-lab`:

| Setting                                                       |                                                                                                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONNECT_SYSTEMS`                                             | the names of all systems, with commas between them: `test-lab,other`                                                                                                            |
| `CONNECT_TEST_LAB_NAME`                                       | what people read                                                                                                                                                                |
| `CONNECT_TEST_LAB_FHIR_URL`, `…_AUTHORIZE_URL`, `…_TOKEN_URL` | the three addresses, with `https`                                                                                                                                               |
| `CONNECT_TEST_LAB_CLIENT_ID`                                  |                                                                                                                                                                                 |
| `CONNECT_TEST_LAB_CLIENT_SECRET`                              | only if they gave you one. Keep it where the other secrets are.                                                                                                                 |
| `CONNECT_TEST_LAB_SCOPES`                                     | only if they want other ones than in `DEFAULT_SCOPES` (`apps/api/src/connect/systems.ts`). Add `offline_access` there if the permission should last longer than the first hour. |

A system with a setting missing or wrong is not offered, and the API says at its start which setting it is. Do not change the address of a FHIR server later: records are known by it, so all of them would come in a second time.

The public test server at <https://launch.smarthealthit.org> has made-up patients. `apps/api/.env.example` has its addresses.

## How it is kept safe

- The API asks only the addresses in the settings. Nothing that a person sends can name another, redirects are refused, and a next page is read only at the same server.
- Tokens, and the name of the patient there, are encrypted. They are never logged, and disconnecting deletes them. The other company is not told: people can also end the permission there.
- The person first sees whose records they are, and says that it is them. If the birth date is another one than in the account, nothing comes in.
- A record that the person removed does not come back. One that the other system takes back can't be confirmed.
