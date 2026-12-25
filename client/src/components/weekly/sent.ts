import { format, parseISO } from "date-fns";

/** "Thursday 17 Dec, 6:10 pm", where the reader is. */
export const sentWords = (createdAt: string) => format(parseISO(createdAt), "EEEE d MMM, h:mm aaa");
