import records from "../../data/design-proposals.json";
import { indexDesigns } from "./design-proposals";

export const designsByPermit = indexDesigns(records);
