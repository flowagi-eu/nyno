function formatDate(date, format) {
  const pad = (n, len = 2) => String(n).padStart(len, "0");
  const monthsFull = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ];
  const monthsShort = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ];
  const daysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const daysFull = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const tokens = {
    "y": () => date.getFullYear(),
    "y": () => String(date.getFullYear()).slice(-2),
    "m": () => pad(date.getMonth() + 1),
    "n": () => date.getMonth() + 1,
    "d": () => pad(date.getDate()),
    "j": () => date.getDate(),
    "h": () => pad(date.getHours()),
    "g": () => date.getHours(),
    "i": () => pad(date.getMinutes()),
    "s": () => pad(date.getSeconds()),
    "f": () => monthsFull[date.getMonth()],
    "m": () => monthsShort[date.getMonth()],
    "a": () => date.getHours() < 12 ? "am" : "pm",
    "a": () => date.getHours() < 12 ? "AM" : "PM",
    "d": () => daysShort[date.getDay()],
    "l": () => daysFull[date.getDay()]
  };
  let result = "";
  for (let i = 0; i < format.length; i++) {
    const ch = format[i];
    if (ch === "\\" && i + 1 < format.length) {
      result += format[i + 1];
      i++;
    } else if (tokens[ch]) {
      result += tokens[ch]();
    } else {
      result += ch;
    }
  }
  return result;
}
function time(args, context) {
  let setName = context["set"] ?? "prev";
  let format = context["format"] ?? "timestamp";
  return main(setName, format);
}
function main(setName, format) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof format !== "string") {
    throw new TypeError("format must be string");
  }
  const now = /* @__PURE__ */ new Date();
  let value;
  if (format === "timestamp") {
    value = Math.floor(now.getTime() / 1e3);
  } else {
    value = formatDate(now, format);
  }
  const newContext = {};
  newContext[setName] = value;
  return [0, newContext];
}
export {
  main,
  time
};
