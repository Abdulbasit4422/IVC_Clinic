# IVC Clinic Records: setup

About 15 minutes. You need the clinic's Google account, **mssnbzoneclinic@gmail.com**, and a Netlify account.

    site/                    the app. This is the folder you drag onto Netlify
    google-backend/Code.gs   the Google side: makes the Form and Sheet and guards the records
    netlify.toml             only used if you deploy from GitHub

Until step 3 is done the app runs in practice mode with made-up patients, so you can put it online first and let staff try it.

## 1. Make the Google Form and Sheet

1. Open a private (incognito) browser window, sign in as **mssnbzoneclinic@gmail.com**, then open https://script.google.com and choose **New project**. The private window matters: when several Google accounts are signed in together, Google can use the wrong one.
2. Delete what is there, paste in everything from `google-backend/Code.gs`, and save.
3. In the toolbar choose the function **setup** and press **Run**.
4. Google asks for permission. Because it is your own script it warns that the app isn't verified: choose **Advanced**, then **Go to (project name)**, then **Allow**.
5. Open the **Execution log**. It shows the first username (`lead`), a starter passcode, and links to the Form and the Sheet. Keep these private.

## 2. Turn it on

Stay in the same private window.

1. **Deploy > New deployment**. Click the gear and choose **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**. (Staff still need a username and passcode. "Anyone" only lets the site reach the script.)
3. Press **Deploy** and copy the **Web app URL**, which ends in `/exec`.
4. Open that URL in a browser. You should see "The IVC clinic backend is running."

## 3. Connect the site and publish it

1. Open `site/config.js` in any text editor and paste the URL between the quotes after `apiUrl:`. Save.
2. Check the other settings there: the camp name and centre, the Kiddie Clinic age limit, and the lists of tests and diagnoses.
3. Go to https://app.netlify.com/drop and drag in the **site** folder.
4. To change something later, open the site's **Deploys** page in Netlify and drag the updated `site` folder there. The address stays the same.

## 4. Before the first patient

1. Sign in as `lead`, choose your own passcode, then open **Staff** and put in your real name (it prints on referral letters).
2. Add every doctor, nurse, desk, lab and pharmacy person with their own username. Give doctors and nurses their clinic.
3. Ask pharmacy to open **Drugs > Upload drug list**. The template is on that page.
4. Do one full test on two phones: register "Test Patient", take vitals, request a test, enter the result, prescribe, dispense. Check that it appears in the Google Form's responses.
5. On each phone, use the browser menu to **Add to Home screen**.

Clinical checks for the clinic lead: the vital-sign colour limits are in the function `flags` in `site/core.js`, the age limit and lists are in `site/config.js`. The allergy warning catches common drug families only. It does not replace asking the patient.

## Who can do what

| Role | Can do | Sees |
|---|---|---|
| Records desk | Register, start visits, move between clinics | Assigned clinic. No clinical notes or results |
| Nurse | The above, vital signs, results, progress notes | Assigned clinic |
| Doctor | The above, consultation, tests, prescriptions, outcome, reports | Assigned clinic |
| Laboratory | Enter results | All clinics. Diagnosis, but not the doctor's notes |
| Pharmacy | Drug list, stock, dispensing | All clinics. Diagnosis, but not the doctor's notes |
| Clinic lead | Everything, and staff accounts | All clinics |

## If something goes wrong

- **setup says you are signed in as someone else.** Nothing was created. Use a private window signed in only as mssnbzoneclinic@gmail.com.
- **The network drops.** Keep working. Entries wait on the device and send when it returns. The status at the top shows how many are waiting. Don't clear the browser while it shows some. A new patient's number appears once their entry is sent.
- **Someone forgets a passcode.** The lead sets a new starter passcode under Staff.
- **The lead is locked out.** In Apps Script run **resetLeadPasscode** and read the log.
- **The Sheet's tabs are damaged.** In Apps Script run **rebuildFromForm**. It rebuilds Patients, Visits and Drugs from the Form's responses. Do it when the clinic is quiet.
- **You changed Code.gs.** Use **Deploy > Manage deployments > Edit > New version**. A new deployment would change the URL.
- **You changed core.js.** The same rules are in the second half of `Code.gs`, so change both.

## Looking after the records

These are health records, many of them children's. Under the Nigeria Data Protection Act 2023, health data is sensitive personal data.

- Turn on 2-step verification for mssnbzoneclinic@gmail.com, with a recovery phone that a clinic lead holds. Only one or two people should know its password. Everyone else signs in to the app with their own username.
- Don't share the Form link or the Sheet. People with the Sheet can read every patient.
- Tell patients, or a child's guardian, that the clinic keeps a record.
- Staff should sign out on shared phones. Signing out removes the records from that phone.
- When camp ends, stop the web app (**Deploy > Manage deployments > Archive**) and decide who keeps the records and for how long.

## Another centre

For Auchi or Port Harcourt, repeat these steps in the same Google account with a separate Apps Script project and Netlify site, and change `centre` in `config.js`. Each centre then keeps its own records.
