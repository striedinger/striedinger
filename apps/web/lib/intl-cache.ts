function getCachedFormatter<Formatter>(
  formatterCache: Map<string, Formatter>,
  key: string,
  create: () => Formatter,
): Formatter {
  let formatter = formatterCache.get(key);
  if (formatter === undefined) {
    formatter = create();
    formatterCache.set(key, formatter);
  }
  return formatter;
}

const cacheNumberFormat = new Map<string, Intl.NumberFormat>();
export function getNumberFormat(locale: string, options: Readonly<Intl.NumberFormatOptions>) {
  return getCachedFormatter(
    cacheNumberFormat,
    `number|${locale}|${JSON.stringify(options)}`,
    function createNumberFormat() {
      return new Intl.NumberFormat(locale, options);
    },
  );
}

const cacheDateTimeFormat = new Map<string, Intl.DateTimeFormat>();
export function getDateTimeFormat(locale: string, options: Readonly<Intl.DateTimeFormatOptions>) {
  return getCachedFormatter(
    cacheDateTimeFormat,
    `date|${locale}|${JSON.stringify(options)}`,
    function createDateTimeFormat() {
      return new Intl.DateTimeFormat(locale, options);
    },
  );
}

const cacheRelativeTimeFormat = new Map<string, Intl.RelativeTimeFormat>();
export function getRelativeTimeFormat(
  locale: string,
  options: Readonly<Intl.RelativeTimeFormatOptions>,
) {
  return getCachedFormatter(
    cacheRelativeTimeFormat,
    `relative|${locale}|${JSON.stringify(options)}`,
    function createRelativeTimeFormat() {
      return new Intl.RelativeTimeFormat(locale, options);
    },
  );
}

const cacheDisplayNames = new Map<string, Intl.DisplayNames>();
export function getDisplayNames(locale: string, options: Readonly<Intl.DisplayNamesOptions>) {
  return getCachedFormatter(
    cacheDisplayNames,
    `display-names|${locale}|${JSON.stringify(options)}`,
    function createDisplayNames() {
      return new Intl.DisplayNames(locale, options);
    },
  );
}

const cacheCollator = new Map<string, Intl.Collator>();
export function getCollator(locale: string, options: Readonly<Intl.CollatorOptions>) {
  return getCachedFormatter(
    cacheCollator,
    `collator|${locale}|${JSON.stringify(options)}`,
    function createCollator() {
      return new Intl.Collator(locale, options);
    },
  );
}
