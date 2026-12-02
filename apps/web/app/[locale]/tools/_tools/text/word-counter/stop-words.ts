const stopWordLists: Readonly<Record<string, string>> = {
  en: "a about above after again against all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves it's don't i'm you're isn't aren't wasn't weren't can't won't",
  es: "a al algo algunos ante antes como con contra cual cuando de del desde donde durante e el ella ellas ellos en entre era es esa ese eso esta este esto estos fue ha hasta hay la las le les lo los mas me mi mucho muy más nada ni no nos nosotros o os otra otro para pero poco por porque que quien qué se sea ser si sin sobre son su sus también te tiene todo tu tus un una uno unos y ya yo él",
  de: "aber alle als also am an auch auf aus bei bin bis da damit dann das dass dem den der des die dies diese dieser doch dort du durch ein eine einem einen einer es für hat hatte ich ihr im in ist ja jede kann kein mit muss nach nicht noch nur ob oder ohne sein sich sie sind so über um und uns unter vom von vor war was wenn wer wie wir wird wo zu zum zur",
  it: "a ad al alla alle anche che chi ci come con cui da dal dalla dei del della delle di dove e ed era gli ha hanno i il in io la le lei lo loro lui ma mi mio ne nel nella noi non o per perché più quale quando questo qui se sei si sono su sua sue suo tra tu tutti un una uno è",
  fr: "à au aux avec ce ces cette dans de des du elle en est et eux il ils je la le les leur lui ma mais me même mes moi mon ne nos notre nous on ou où par pas pour qu que qui sa se ses son sont sur ta te tes toi ton tu un une vos votre vous y été être c'est l'",
  pt: "a ao aos as até com como da das de do dos e é ela elas ele eles em entre era essa esse esta este eu foi há isso já la lhe mais mas me mesmo meu minha muito na nas não nem no nos nós o os ou para pela pelo por qual quando que quem se sem ser seu sua são também te tem um uma você",
  zh: "的 了 和 是 在 我 有 他 这 中 你 也 就 不 人 都 一 一个 上 们 到 说 要 去 会 着 没有 看 好 自己 那 她 它 与 及 或 等 被 把 让 从 对 而 之 其 但 如果 因为 所以 我们 你们 他们",
  ja: "の に は を た が で て と し れ さ ある いる も する から な こと として い や れる など なっ ない この ため その あっ よう また もの という あり まで られ なる へ か だ これ によって により おり より による ず なり られる において ば なかっ なく しかし について せ だっ その後 できる それ う ので なお のみ でき き つ における および いう さらに でも ら たり その他 に関する たち ます ん なら です",
};

/** The stop words of English plus a second language, such as the visitor's. */
export function getStopWords(locale: string) {
  const language = locale.split("-")[0] ?? "en";
  return new Set(`${stopWordLists["en"] ?? ""} ${stopWordLists[language] ?? ""}`.split(" "));
}
