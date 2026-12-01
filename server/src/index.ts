import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import { authRouter } from "./routes/auth";
import { appointmentsRouter } from "./routes/appointments";
import { visitTypesRouter } from "./routes/visitType";
import { requireSession } from "./middleware/requireSession";
import { patientsRouter } from "./routes/patients";
import { slotsRouter } from "./routes/slots";


const app = express();
app.use(express.json());
app.use(cookieParser());    

app.use("/api/auth", authRouter);
app.use("/api/appointments", requireSession, appointmentsRouter);
app.use("/api/visit-types", requireSession, visitTypesRouter);
app.use("/api/patients", requireSession, patientsRouter);
app.use("/api/slots", requireSession, slotsRouter);

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));