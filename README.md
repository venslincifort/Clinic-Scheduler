Clinic Scheduler
A scheduling app for clinic providers, built as a full-stack portfolio project with a healthcare focus.
Only providers log in. Patients don't have accounts; they're just records that providers manage. It's still early, and everything in it uses fake data.

Where things stand
What I've done so far
Set up the project with a client folder and a server folder
Added Docker Compose so Postgres and Redis run locally
Wrote the Prisma schema for providers and an audit log, and ran the first migration
Set up the client with Vite, React, and TypeScript

What I'm working on now
The provider login page
What's left
Seed a test provider so I have an account to log in with
Build the backend and the login, logout, and "who am I" endpoints
Store sessions in Redis and sign providers out after 20 minutes of inactivity
Rate limit login attempts
Connect the login page to the backend and write tests for it
Add tables for patients, appointments, visit types, and provider availability
Generate open appointment slots, handling 

time zones
Stop double-booking at the database level
Book, cancel, and reschedule appointments
Build the provider calendar view and the patient intake forms
Send appointment reminders
Set up CI, deploy a live demo, and add screenshots

Tech stack
React, TypeScript, and Vite on the frontend
Node and TypeScript on the backend (not built yet)
PostgreSQL with Prisma
Redis for sessions (not built yet)
Docker Compose for local development

Running it locally
Start the databases from the project root:
bash
docker compose up -d
Set up the database:
bash
cd server
cp .env.example .env
npm install
npx prisma migrate dev
Start the client:
bash
cd ../client
cp .env.example .env.local
npm install
npm run dev
Then open http://localhost:5173.

A note on security
I'm following some habits from healthcare software, like keeping an audit log and signing people out after a period of inactivity. This is a demo with fake data, though, and it isn't HIPAA compliant.

Here is a screenshot of the login UI, it currently isn't connected to the back end 
<img width="1359" height="794" alt="Screenshot 2026-11-23 at 12 03 34 AM" src="https://github.com/user-attachments/assets/92131c7d-7488-434d-a5bb-37bd49f7fa4e" />

11/28/26 7:54pm Eastern time

I've updated my prisma table to include the "lasName" column in the "Patients" table since I didn't realize I hadn't migrated it during my last commit. I also finished the "VisitType",and "Patients" routing

12/01/2026 6:57pm Eastern time

The scheduling page is complete, this is an initial preview of the scheduling page
<img width="1015" height="791" alt="Screenshot 2026-12-01 at 6 19 16 PM" src="https://github.com/user-attachments/assets/47abdfa1-8154-4f81-9738-81f809109962" />

From the scheduling page, you can choose to book an appointment and/or create a new patient 
<img width="1017" height="797" alt="Screenshot 2026-12-01 at 6 32 22 PM" src="https://github.com/user-attachments/assets/a79d14a8-244e-4784-92af-322d8bc3b57f" />

In this screenshot, I selected a patient that I created (Williams Goodswill) to create an appointment and select an available time slot
<img width="1014" height="796" alt="Screenshot 2026-12-01 at 6 33 24 PM" src="https://github.com/user-attachments/assets/b8804c6e-e94b-4f78-b62f-88c4b0f29f2c" />

After creating an appointment, the scheduling page will change to reflect the appointment and timeslot
<img width="1013" height="793" alt="Screenshot 2026-12-01 at 6 33 30 PM" src="https://github.com/user-attachments/assets/cb1a0dbb-6adc-4e48-8c93-0a741b216f88" />

In this screenshot, I attempted to create another appointment for another patient (Test patient), but the double_booking constraint that was set in the db prevents timeslots to be booked if it's currently being used
<img width="1011" height="786" alt="Screenshot 2026-12-01 at 6 34 14 PM" src="https://github.com/user-attachments/assets/e5744c1a-bc86-47bb-84ef-b5d1c96fed1b" />

This page allows you to either reschedule, cancel, or mark an appointment completed
<img width="1014" height="791" alt="Screenshot 2026-12-01 at 6 34 05 PM" src="https://github.com/user-attachments/assets/578a4086-10d2-45bf-a1ce-33bfbd291a90" />

Note:After reviewing the screenshots I realized I set Goodsman's birth year to 0026 instead of 2004 like I intended





