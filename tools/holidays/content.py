"""Original B1 texts. Sentence order is German, Russian, Ukrainian, Arabic."""

BUNDESBANK = (
    'bundesbank', 'Deutsche Bundesbank · Feiertage in Deutschland',
    'https://www.bundesbank.de/resource/blob/749314/d727f4a4d67d280c9d80b52c0f275e9c/472B63F073F071307366337C94F8C870/feiertage-in-deutschland-1-data.pdf',
)

EVENTS = [
    ('dreikoenige', (1, 6),
     'Heilige Drei Könige|День трёх королей|День трьох королів|عيد الملوك الثلاثة',
     'Германия · Баден-Вюртемберг, Бавария и Саксония-Анхальт|Німеччина · Баден-Вюртемберг, Баварія та Саксонія-Ангальт|ألمانيا · بادن-فورتمبيرغ وبافاريا وساكسونيا-أنهالت',
     [
         BUNDESBANK,
         ('segen', 'Kindermissionswerk · Fragen zum Sternsingen', 'https://www.sternsinger.de/sternsingen/faq/'),
         ('aktion', 'Kindermissionswerk · Dreikönigssingen', 'https://www.sternsinger.de/sternsingen/bischoefliche-ordnung-zur-aktion-dreikoenigssingen/'),
     ], [
         ('bundesbank', '''Am 6. Januar ist in Baden-Württemberg, Bayern und Sachsen-Anhalt ein gesetzlicher Feiertag.|6 января — официальный праздник в Баден-Вюртемберге, Баварии и Саксонии-Анхальт.|6 січня — офіційне свято в Баден-Вюртемберзі, Баварії та Саксонії-Ангальт.|السادس من يناير عطلة رسمية في بادن-فورتمبيرغ وبافاريا وساكسونيا-أنهالت.'''),
         ('segen,aktion', '''Anfang Januar gehen vielerorts Kinder als Sternsinger von Tür zu Tür.|В начале января во многих местах дети ходят от двери к двери с рождественскими песнями и звездой.|На початку січня в багатьох місцях діти ходять від дверей до дверей із різдвяними піснями та зіркою.|في أوائل يناير يطوف الأطفال في أماكن كثيرة من باب إلى باب وهم ينشدون ويحملون نجمة الميلاد.
Sie sammeln Spenden und hinterlassen den Segen C+M+B an der Haustür.|Они собирают пожертвования и оставляют на входной двери благословение C+M+B.|Вони збирають пожертви й залишають на вхідних дверях благословення C+M+B.|يجمعون التبرعات ويتركون البركة C+M+B على باب المنزل.
Die drei Buchstaben bedeuten heute: Christus segne dieses Haus.|Сегодня эти три буквы означают «Христос, благослови этот дом».|Сьогодні ці три літери означають «Христе, благослови цей дім».|تعني هذه الحروف الثلاثة اليوم: ليبارك المسيح هذا البيت.'''),
     ]),
    ('frauentag', (3, 8),
     'Internationaler Frauentag|Международный женский день|Міжнародний жіночий день|اليوم العالمي للمرأة',
     'Германия · Берлин и Мекленбург — Передняя Померания|Німеччина · Берлін і Мекленбург — Передня Померанія|ألمانيا · برلين ومكلنبورغ-فوربومرن',
     [
         ('berlin', 'Land Berlin · Sonn- und Feiertagsrecht', 'https://www.berlin.de/sen/inneres/buerger-und-staat/verfassungs-und-verwaltungsrecht/artikel.1435639.php'),
         ('mv', 'Landesregierung Mecklenburg-Vorpommern · Frauentag', 'https://www.regierung-mv.de/Aktuell/?id=211797&processor=processor.sa.pressemitteilung'),
     ], [
         ('berlin,mv', '''Am 8. März geht es um die gleichen Rechte für Frauen und Männer.|8 марта говорят о равных правах женщин и мужчин.|8 березня говорять про рівні права жінок і чоловіків.|في الثامن من مارس يدور الحديث حول المساواة في الحقوق بين النساء والرجال.
In Berlin ist der Tag ein gesetzlicher Feiertag.|В Берлине это официальный праздник.|У Берліні це офіційне свято.|وهو عطلة رسمية في برلين.
In Mecklenburg-Vorpommern gilt das seit 2023.|В Мекленбурге — Передней Померании официальный выходной появился в 2023 году.|У Мекленбурзі — Передній Померанії офіційний вихідний запровадили у 2023 році.|وفي مكلنبورغ-فوربومرن بدأ العمل بذلك عام 2023.'''),
         ('mv', '''Dort werden auch Frauen für ihr Engagement ausgezeichnet.|Там также награждают женщин за их вклад в общественную жизнь.|Там також відзначають жінок за їхній внесок у суспільне життя.|وتُكرَّم هناك أيضًا نساء تقديرًا لجهودهن في المجتمع.'''),
     ]),
    ('ostern', ('easter', 0),
     'Ostern|Пасха|Великдень|عيد الفصح',
     'Германия · вся страна|Німеччина · уся країна|ألمانيا · جميع أنحاء البلاد',
     [
         ('unesco', 'Deutsche UNESCO-Kommission · Osterräderlauf', 'https://www.unesco.de/staette/osterraederlauf-in-luegde/'),
         ('lausitz', 'Deutsche UNESCO-Kommission · Bräuche der Lausitzer Sorben', 'https://www.unesco.de/staette/gesellschaftliche-braeuche-und-feste-der-lausitzer-sorben-im-jahreslauf/'),
         ('brandenburg', 'Land Brandenburg · Feiertagsgesetz (FTG) § 2', 'https://bravors.brandenburg.de/gesetze/ftg_2015'),
         ('kirche', 'Evangelisch.de · Ostern', 'https://www.evangelisch.de/themen/ostern'),
     ], [
         ('kirche', '''Ostern ist das wichtigste Fest der Christen und wird in ganz Deutschland gefeiert.|Пасха — главный христианский праздник, её отмечают по всей Германии.|Великдень — головне християнське свято, його відзначають по всій Німеччині.|عيد الفصح أهم أعياد المسيحيين، ويُحتفل به في جميع أنحاء ألمانيا.'''),
         ('brandenburg', '''Der Ostersonntag ist ohnehin ein Sonntag und damit frei.|Пасхальное воскресенье — и так воскресенье, то есть выходной.|Великодня неділя — і так неділя, тобто вихідний.|أحد الفصح يوم أحد في كل الأحوال، أي يوم عطلة.
Brandenburg nennt ihn in seinem Feiertagsgesetz trotzdem ausdrücklich als gesetzlichen Feiertag.|Но Бранденбург прямо называет его официальным праздником в своём законе о праздниках.|Але Бранденбург прямо називає його офіційним святом у своєму законі про свята.|ومع ذلك تنص ولاية براندنبورغ صراحةً في قانون العطلات على أنه عطلة رسمية.'''),
         ('unesco', '''In Lügde sieht der Ostersonntag besonders aus.|Пасхальное воскресенье в Люгде выглядит по-особенному.|Великодня неділя в Люґде має особливий вигляд.|يبدو أحد الفصح مختلفًا في بلدة لوغده.
Wenn es dunkel wird, rollen brennende Holzräder den Osterberg hinunter.|Когда темнеет, с горы Остерберг скатываются горящие деревянные колёса.|Коли сутеніє, з гори Остерберґ скочуються палаючі дерев’яні колеса.|حين يحل الظلام تتدحرج عجلات خشبية مشتعلة من تل أوستربرغ.
Der Osterräderlauf bringt Menschen aus der Stadt und Gäste zusammen.|На зрелище собираются и жители города, и гости.|На видовище збираються і жителі міста, і гості.|ويجمع هذا التقليد سكان البلدة وزوارها.'''),
         ('lausitz', '''In der sächsischen Oberlausitz pflegen katholische Sorben einen anderen Brauch.|В саксонской Верхней Лужице у католиков из числа лужицких сербов есть свой обычай.|У саксонській Верхній Лужиці католики з-поміж лужицьких сербів мають свій звичай.|في لوساتيا العليا بولاية ساكسونيا يحافظ الصوربيون الكاثوليك على تقليد خاص بهم.
Beim Osterreiten ziehen sie auf Pferden durch die Region.|Во время пасхального конного шествия они проезжают верхом по окрестностям.|Під час великодньої кінної ходи вони їдуть верхи околицями.|ففي موكب الفصح يجوبون المنطقة على ظهور الخيل.'''),
     ]),
    ('fronleichnam', ('easter', 60),
     'Fronleichnam|Праздник Тела Христова|Свято Тіла Христового|عيد جسد المسيح',
     'Германия · шесть земель и отдельные общины|Німеччина · шість земель і окремі громади|ألمانيا · ست ولايات وبعض البلديات',
     [
         ('kirche', 'Erzbistum München und Freising · Fronleichnam', 'https://www2.erzbistum-muenchen.de/pfarrei/pv-peiting-hohenpeissenberg/kirchenjahr-fronleichnam/117230'),
         ('seehausen', 'Gemeinde Seehausen · Seeprozession', 'https://www.seehausen-am-staffelsee.de/brauchtum-feste-traditionen.html'),
         ('koeln', 'Stadt Köln · Mülheimer Gottestracht', 'https://www.stadt-koeln.de/artikel/06802/index.html'),
         BUNDESBANK,
     ], [
         ('kirche', '''Fronleichnam ist ein katholisches Fest und fällt auf einen Donnerstag, 60 Tage nach Ostern.|Праздник Тела Христова отмечают католики в четверг, через 60 дней после Пасхи.|Свято Тіла Христового католики відзначають у четвер, через 60 днів після Великодня.|عيد جسد المسيح عيد كاثوليكي يوافق يوم خميس بعد الفصح بستين يومًا.'''),
         ('seehausen', '''In Seehausen zieht die Prozession durch geschmückte Straßen bis zum Staffelsee.|В Зеехаузене процессия идёт по украшенным улицам до озера Штаффельзе.|У Зеегаузені процесія йде прикрашеними вулицями до озера Штаффельзе.|في زيهاوزن يمر الموكب في شوارع مزينة حتى يصل إلى بحيرة شتافلزيه.
Dann geht es in vielen Booten weiter bis zur Insel Wörth.|Затем участники пересаживаются в лодки и плывут до острова Вёрт.|Потім учасники сідають у човни й пливуть до острова Верть.|ثم يواصل المشاركون الرحلة في قوارب كثيرة حتى جزيرة فيرت.'''),
         ('koeln', '''Auch in Köln-Mülheim gehört das Wasser zum Fest.|В кёльнском районе Мюльхайм праздник тоже связан с водой.|У кельнському районі Мюльгайм свято теж пов’язане з водою.|وفي حي مولهايم بمدينة كولونيا يشكل الماء أيضًا جزءًا من الاحتفال.
Bei der Mülheimer Gottestracht fahren Schiffe in einer Prozession auf dem Rhein.|Во время традиционной Мюльхаймской процессии по Рейну идут суда.|Під час традиційної Мюльгаймської процесії Рейном ідуть судна.|فخلال موكب مولهايم التقليدي تسير السفن في نهر الراين.'''),
         ('bundesbank', '''Gesetzlicher Feiertag ist Fronleichnam in Baden-Württemberg, Bayern und Hessen.|Праздник Тела Христова — официальный выходной в Баден-Вюртемберге, Баварии и Гессене.|Свято Тіла Христового — офіційний вихідний у Баден-Вюртемберзі, Баварії та Гессені.|عيد جسد المسيح عطلة رسمية في بادن-فورتمبيرغ وبافاريا وهيسن.
Das gilt auch in Nordrhein-Westfalen, Rheinland-Pfalz und im Saarland.|Это правило также действует в Северном Рейне — Вестфалии, Рейнланд-Пфальце и Сааре.|Це правило також діє в Північному Рейні — Вестфалії, Рейнланд-Пфальці та Саарі.|وينطبق ذلك أيضًا في شمال الراين-وستفاليا وراينلاند-بفالتس وسارلاند.
In Sachsen und Thüringen gilt der Feiertag in einigen Gemeinden.|В Саксонии и Тюрингии выходной действует в отдельных общинах.|У Саксонії та Тюрингії вихідний діє в окремих громадах.|وفي ساكسونيا وتورينغن تسري العطلة في بعض البلديات.'''),
     ]),
    ('bundesfeier', (8, 1),
     'Schweizer Bundesfeier|Национальный день Швейцарии|Національний день Швейцарії|العيد الوطني السويسري',
     'Швейцария|Швейцарія|سويسرا',
     [
         ('tourismus', 'Schweiz Tourismus · 1. August', 'https://www.myswitzerland.com/de/erlebnisse/veranstaltungen/braeuche-im-sommer-und-herbst/der-1-august-bundesfeier/'),
         ('bundesrat', 'Eidgenössisches Finanzdepartement · Bundesfeier auf dem Rütli', 'https://www.efd.admin.ch/de/rede-brkks-1-august-2025-ruetli-de'),
     ], [
         ('tourismus', '''Am 1. August feiert die Schweiz ihren Nationalfeiertag.|1 августа Швейцария отмечает национальный праздник.|1 серпня Швейцарія відзначає національне свято.|تحتفل سويسرا بعيدها الوطني في الأول من أغسطس.
Der Tag erinnert an den Bundesbrief von 1291.|Этот день напоминает о Союзной грамоте 1291 года.|Цей день нагадує про Союзну грамоту 1291 року.|يذكّر هذا اليوم بالميثاق الاتحادي لعام 1291.'''),
         ('tourismus,bundesrat', '''In manchen Orten gehen Kinder mit Lampions durch die Straßen.|В некоторых местах дети идут по улицам с бумажными фонариками.|У деяких місцях діти йдуть вулицями з паперовими ліхтариками.|في بعض الأماكن يمشي الأطفال في الشوارع حاملين فوانيس ورقية.
Eine bekannte Feier findet auf der Rütliwiese über dem Vierwaldstättersee statt.|Один из самых известных праздников проходит на лугу Рютли над Фирвальдштетским озером.|Одне з найвідоміших святкувань проходить на лузі Рютлі над Фірвальдштетським озером.|ومن أشهر الاحتفالات ذلك الذي يقام في مرج روتلي المطل على بحيرة لوتسرن.'''),
     ]),
    ('augsburger-friedensfest', (8, 8),
     'Augsburger Hohes Friedensfest|Праздник мира в Аугсбурге|Свято миру в Аугсбурзі|عيد السلام في أوغسبورغ',
     'Германия · Аугсбург, Бавария|Німеччина · Аугсбург, Баварія|ألمانيا · أوغسبورغ، بافاريا',
     [
         ('stadt', 'Stadt Augsburg · Hohes Friedensfest', 'https://www.augsburg.de/kultur/friedensstadt-augsburg/hohes-friedensfest'),
         ('gesetz', 'Bayerisches Feiertagsgesetz · Art. 1', 'https://www.gesetze-bayern.de/Content/Document/BayFTG-1'),
     ], [
         ('stadt,gesetz', '''Der 8. August ist in Augsburg ein eigener gesetzlicher Feiertag.|8 августа в Аугсбурге свой официальный выходной.|8 серпня в Аугсбурзі свій офіційний вихідний.|الثامن من أغسطس عطلة رسمية خاصة بمدينة أوغسبورغ.
Das Fest erinnert daran, dass die Protestanten nach dem Dreißigjährigen Krieg ihren Glauben wieder frei leben konnten.|Праздник напоминает о том, что после Тридцатилетней войны протестанты снова могли свободно исповедовать свою веру.|Свято нагадує про те, що після Тридцятилітньої війни протестанти знову могли вільно сповідувати свою віру.|يذكّر العيد بأن البروتستانت تمكنوا بعد حرب الثلاثين عامًا من ممارسة شعائرهم بحرية من جديد.'''),
         ('stadt', '''Heute sitzen Menschen auf dem Rathausplatz zusammen an der Friedenstafel.|Сегодня на Ратушной площади жители и гости садятся за общий стол мира.|Сьогодні на Ратушній площі жителі та гості сідають за спільний стіл миру.|واليوم يجلس الناس معًا حول مائدة السلام في ساحة دار البلدية.
Auch in den Stadtteilen gibt es solche Tische.|Такие столы накрывают и в районах города.|Такі столи накривают і в районах міста.|وتقام موائد مماثلة في أحياء المدينة أيضًا.'''),
     ]),
    ('deutsche-einheit-tag', (10, 3),
     'Tag der Deutschen Einheit|День германского единства|День німецької єдності|يوم الوحدة الألمانية',
     'Германия · вся страна|Німеччина · уся країна|ألمانيا · جميع أنحاء البلاد',
     [
         ('chronik', 'Bundesregierung · 3. Oktober 1990', 'https://www.bundesregierung.de/breg-de/schwerpunkte/deutsche-einheit/die-einheit-ist-wirklichkeit-432814'),
         ('bremen', 'Bundesregierung · Tag der Deutschen Einheit in Bremen', 'https://www.bundesregierung.de/breg-de/leichte-sprache/tag-der-deutschen-einheit-2454562'),
     ], [
         ('chronik', '''Am 3. Oktober 1990 wurde Deutschland wieder ein Land.|3 октября 1990 года Германия снова стала единой страной.|3 жовтня 1990 року Німеччина знову стала єдиною країною.|في الثالث من أكتوبر 1990 أصبحت ألمانيا دولة واحدة من جديد.
Seitdem ist der 3. Oktober in ganz Deutschland ein Feiertag.|С тех пор 3 октября — праздник во всей Германии.|Відтоді 3 жовтня — свято в усій Німеччині.|ومنذ ذلك الحين أصبح الثالث من أكتوبر عطلة في أنحاء ألمانيا كلها.'''),
         ('bremen', '''Jedes Jahr lädt ein anderes Bundesland zur zentralen Feier ein.|Каждый год на главное празднование приглашает новая федеральная земля.|Щороку на головне святкування запрошує інша федеральна земля.|في كل عام تستضيف ولاية اتحادية مختلفة الاحتفال الرئيسي.
2026 war die Feier in Bremen.|В 2026 году праздник принимал Бремен.|У 2026 році святкування приймав Бремен.|وفي عام 2026 أقيم الاحتفال في بريمن.'''),
     ]),
    ('nationalfeiertag-oesterreich', (10, 26),
     'Österreichischer Nationalfeiertag|Национальный день Австрии|Національний день Австрії|العيد الوطني النمساوي',
     'Австрия|Австрія|النمسا',
     [
         ('parlament', 'Österreichisches Parlament · Staatsvertrag und Neutralität', 'https://www.parlament.gv.at/verstehen/historisches/1945-1995/staatsvertrag'),
         ('archiv', 'Parlamentsarchiv · Eine freiwillige Verpflichtung', 'https://www.parlament.gv.at/fachinfos/parlamentsarchiv/Eine-freiwillige-Verpflichtung'),
     ], [
         ('parlament,archiv', '''Am 26. Oktober feiert Österreich seinen Nationalfeiertag.|26 октября Австрия отмечает национальный праздник.|26 жовтня Австрія відзначає національне свято.|تحتفل النمسا بعيدها الوطني في السادس والعشرين من أكتوبر.
An diesem Tag beschloss das Parlament im Jahr 1955 die Neutralität Österreichs.|В этот день в 1955 году парламент принял закон о нейтралитете Австрии.|Цього дня 1955 року парламент ухвалив закон про нейтралітет Австрії.|في هذا اليوم من عام 1955 أقر البرلمان حياد النمسا.
1956 hieß die Feier noch Tag der Fahne.|В 1956 году праздник ещё называли Днём флага.|У 1956 році свято ще називали Днем прапора.|في عام 1956 كان الاحتفال يُعرف باسم يوم العَلَم.
Seit 1965 ist der 26. Oktober der Nationalfeiertag.|С 1965 года 26 октября стало национальным праздником.|Із 1965 року 26 жовтня є національним святом.|ومنذ عام 1965 أصبح السادس والعشرون من أكتوبر العيد الوطني.'''),
     ]),
    ('reformationstag', (10, 31),
     'Reformationstag|День Реформации|День Реформації|يوم الإصلاح الديني',
     'Германия · девять земель|Німеччина · дев’ять земель|ألمانيا · تسع ولايات',
     [
         ('sachsen', 'REVOSax · Sächsisches Feiertagsgesetz', 'https://www.revosax.sachsen.de/vorschrift/3997-SaechsSFG'),
         ('wartburg', 'Wartburg-Stiftung · Martin Luther', 'https://www.wartburg.de/personen/martin-luther'),
         BUNDESBANK,
     ], [
         ('bundesbank,sachsen', '''Am 31. Oktober ist der Reformationstag in neun Bundesländern ein gesetzlicher Feiertag.|31 октября День Реформации — официальный выходной в девяти федеральных землях.|31 жовтня День Реформації — офіційний вихідний у дев’ятьох федеральних землях.|يوم الإصلاح الديني في الحادي والثلاثين من أكتوبر عطلة رسمية في تسع ولايات اتحادية.
Dazu gehören Bremen, Hamburg, Niedersachsen und Schleswig-Holstein.|В их числе Бремен, Гамбург, Нижняя Саксония и Шлезвиг-Гольштейн.|Серед них Бремен, Гамбург, Нижня Саксонія та Шлезвіг-Гольштейн.|من بينها بريمن وهامبورغ وساكسونيا السفلى وشليسفيغ-هولشتاين.
Auch in Brandenburg, Mecklenburg-Vorpommern, Sachsen, Sachsen-Anhalt und Thüringen ist der Tag frei.|Этот день также выходной в Бранденбурге, Мекленбурге — Передней Померании, Саксонии, Саксонии-Анхальт и Тюрингии.|Цей день також вихідний у Бранденбурзі, Мекленбурзі — Передній Померанії, Саксонії, Саксонії-Ангальт і Тюрингії.|وهو أيضًا يوم عطلة في براندنبورغ ومكلنبورغ-فوربومرن وساكسونيا وساكسونيا-أنهالت وتورينغن.'''),
         ('wartburg', '''Wer mehr über die Reformation erfahren möchte, kann die Wartburg in Thüringen besuchen.|Чтобы ближе познакомиться с Реформацией, можно посетить замок Вартбург в Тюрингии.|Щоб ближче познайомитися з Реформацією, можна відвідати замок Вартбурґ у Тюрингії.|ومن يرغب في معرفة المزيد عن الإصلاح الديني يمكنه زيارة قلعة فارتبورغ في تورينغن.
Dort übersetzte Martin Luther 1521 und 1522 das Neue Testament ins Deutsche.|Там в 1521 и 1522 годах Мартин Лютер переводил Новый Завет на немецкий.|Там у 1521 і 1522 роках Мартін Лютер перекладав Новий Заповіт німецькою.|هناك ترجم مارتن لوثر العهد الجديد إلى الألمانية في عامي 1521 و1522.'''),
     ]),
    ('buss-und-bettag', ('repentance',),
     'Buß- und Bettag|День покаяния и молитвы|День покаяння і молитви|يوم التوبة والصلاة',
     'Германия · Саксония и Бавария|Німеччина · Саксонія й Баварія|ألمانيا · ساكسونيا وبافاريا',
     [
         ('sachsen', 'REVOSax · Sächsisches Feiertagsgesetz', 'https://www.revosax.sachsen.de/vorschrift/3997-SaechsSFG'),
         ('bayern', 'Bayerisches Kultusministerium · Ferien und Feiertage', 'https://www.km.bayern.de/termine/ferien-und-feiertage'),
         ('kirche', 'Evangelisch.de · Einkehr und Umkehr', 'https://www.evangelisch.de/inhalte/113462/11-09-2013/buss-und-bettag-einkehr-und-umkehr'),
     ], [
         ('kirche', '''Der Buß- und Bettag liegt im November und fällt immer auf einen Mittwoch.|День покаяния и молитвы приходится на ноябрь и всегда выпадает на среду.|День покаяння і молитви припадає на листопад і завжди випадає на середу.|يقع يوم التوبة والصلاة في نوفمبر، ويوافق دائمًا يوم أربعاء.
Für evangelische Christen ist er eine Zeit zum Beten und Nachdenken.|Для протестантов это время молитвы и размышлений.|Для протестантів це час молитви й роздумів.|وهو وقت للصلاة والتأمل لدى المسيحيين البروتستانت.'''),
         ('sachsen,bayern', '''In Sachsen ist der Buß- und Bettag ein gesetzlicher Feiertag.|В Саксонии День покаяния и молитвы — официальный праздник.|У Саксонії День покаяння і молитви — офіційне свято.|يوم التوبة والصلاة عطلة رسمية في ساكسونيا.
In Bayern haben Schülerinnen und Schüler an diesem Tag keinen Unterricht.|В Баварии в этот день у школьников нет уроков.|У Баварії цього дня в школярів немає уроків.|وفي بافاريا لا يتلقى تلاميذ المدارس دروسًا في هذا اليوم.'''),
     ]),
]

BRANDENBURG = ('brandenburg', 'Land Brandenburg · Feiertagsgesetz (FTG) § 2', 'https://bravors.brandenburg.de/gesetze/ftg_2015')
FEUERWERK = ('feuerwerk', 'Erste Verordnung zum Sprengstoffgesetz · § 23', 'https://www.gesetze-im-internet.de/sprengv_1/__23.html')
WEIHNACHTEN = ('weihnachten', 'Evangelisch.de · Weihnachten', 'https://www.evangelisch.de/themen/weihnachten')
ALL = 'Германия · вся страна|Німеччина · уся країна|ألمانيا · جميع أنحاء البلاد'
CUSTOM = 'Германия · традиция, не выходной|Німеччина · традиція, не вихідний|ألمانيا · تقليد، وليس يوم عطلة'
CHURCH = 'Германия · церковный праздник, не выходной|Німеччина · церковне свято, не вихідний|ألمانيا · مناسبة كنسية، وليست يوم عطلة'

EVENTS += [
    ('neujahr', (1, 1),
     'Neujahr|Новый год|Новий рік|رأس السنة الميلادية',
     ALL,
     [BUNDESBANK, FEUERWERK], [
         ('bundesbank', '''Der 1. Januar ist in ganz Deutschland ein gesetzlicher Feiertag.|1 января — официальный выходной во всей Германии.|1 січня — офіційний вихідний в усій Німеччині.|الأول من يناير عطلة رسمية في جميع أنحاء ألمانيا.
Man wünscht sich ein frohes neues Jahr.|Все желают друг другу счастливого Нового года.|Усі бажають одне одному щасливого Нового року.|يتبادل الناس التهاني بالعام الجديد.'''),
         ('feuerwerk', '''Auch am 1. Januar dürfen Erwachsene noch Feuerwerk abbrennen.|1 января взрослым ещё можно запускать фейерверки.|1 січня дорослим ще можна запускати феєрверки.|في الأول من يناير لا يزال يُسمح للبالغين بإطلاق الألعاب النارية.
Danach ist privates Feuerwerk wieder verboten.|После этого частные фейерверки снова запрещены.|Після цього приватні феєрверки знову заборонені.|بعد ذلك تُمنع الألعاب النارية الخاصة من جديد.'''),
     ]),
    ('karfreitag', ('easter', -2),
     'Karfreitag|Страстная пятница|Страсна пʼятниця|الجمعة العظيمة',
     ALL,
     [BUNDESBANK, ('tanz', 'Evangelisch.de · Stiller Feiertag: Kein Tanz an Karfreitag', 'https://www.evangelisch.de/inhalte/99108/25-03-2010')], [
         ('bundesbank', '''Der Karfreitag ist der Freitag vor Ostern und in ganz Deutschland ein gesetzlicher Feiertag.|Страстная пятница — пятница перед Пасхой и официальный выходной во всей Германии.|Страсна пʼятниця — пʼятниця перед Великоднем і офіційний вихідний в усій Німеччині.|الجمعة العظيمة هي الجمعة التي تسبق عيد الفصح، وهي عطلة رسمية في جميع أنحاء ألمانيا.'''),
         ('tanz', '''Christen erinnern an diesem Tag an den Tod von Jesus am Kreuz.|В этот день христиане вспоминают смерть Иисуса на кресте.|Цього дня християни згадують смерть Ісуса на хресті.|يتذكر المسيحيون في هذا اليوم موت يسوع على الصليب.
Der Karfreitag ist ein stiller Feiertag.|Страстная пятница — «тихий» праздник.|Страсна пʼятниця — «тихе» свято.|الجمعة العظيمة يوم عطلة هادئ.
Deshalb sind laute Partys und Tanzveranstaltungen an diesem Tag verboten.|Поэтому шумные вечеринки и танцы в этот день запрещены.|Тому гучні вечірки й танці цього дня заборонені.|لذلك تُمنع الحفلات الصاخبة وحفلات الرقص في هذا اليوم.'''),
     ]),
    ('ostermontag', ('easter', 1),
     'Ostermontag|Пасхальный понедельник|Великодній понеділок|اثنين الفصح',
     ALL,
     [BUNDESBANK, ('kirche', 'Evangelisch.de · Ostern', 'https://www.evangelisch.de/themen/ostern')], [
         ('bundesbank', '''Der Montag nach Ostern ist in ganz Deutschland ein gesetzlicher Feiertag.|Понедельник после Пасхи — официальный выходной во всей Германии.|Понеділок після Великодня — офіційний вихідний в усій Німеччині.|يوم الاثنين الذي يلي عيد الفصح عطلة رسمية في جميع أنحاء ألمانيا.'''),
         ('kirche', '''An Ostern feiern Christen die Auferstehung von Jesus.|На Пасху христиане празднуют воскресение Иисуса.|На Великдень християни святкують воскресіння Ісуса.|يحتفل المسيحيون في عيد الفصح بقيامة يسوع.
Kinder suchen im Garten bunte Eier und Schokolade.|Дети ищут в саду крашеные яйца и шоколад.|Діти шукають у саду крашанки й шоколад.|يبحث الأطفال في الحديقة عن بيض ملوّن وشوكولاتة.
Nach einer alten Tradition bringt der Osterhase die Eier.|По старой традиции яйца приносит пасхальный заяц.|За давньою традицією яйця приносить великодній заєць.|وبحسب تقليد قديم يجلب أرنب الفصح البيض.'''),
     ]),
    ('tag-der-arbeit', (5, 1),
     'Tag der Arbeit|День труда (1 Мая)|День праці (1 Травня)|عيد العمال',
     ALL,
     [BUNDESBANK, ('dgb', 'DGB · Geschichte des 1. Mai', 'https://www.dgb.de/mitmachen/erster-mai/geschichte-des-ersten-mai/'),
      ('bpb', 'Bundeszentrale für politische Bildung · Der Tag der Arbeit', 'https://www.bpb.de/kurz-knapp/hintergrund-aktuell/205623/der-tag-der-arbeit/')], [
         ('bundesbank', '''Der 1. Mai ist in ganz Deutschland ein gesetzlicher Feiertag.|1 мая — официальный выходной во всей Германии.|1 травня — офіційний вихідний в усій Німеччині.|الأول من مايو عطلة رسمية في جميع أنحاء ألمانيا.'''),
         ('dgb,bpb', '''Der Tag der Arbeit kommt aus der Arbeiterbewegung.|День труда появился благодаря рабочему движению.|День праці зʼявився завдяки робітничому руху.|يعود عيد العمال إلى الحركة العمالية.
Schon am 1. Mai 1890 gingen in Deutschland viele Arbeiter auf die Straße.|Уже 1 мая 1890 года в Германии много рабочих вышли на улицы.|Уже 1 травня 1890 року в Німеччині багато робітників вийшли на вулиці.|ففي الأول من مايو 1890 خرج عمال كثيرون إلى الشوارع في ألمانيا.
Heute organisieren die Gewerkschaften an diesem Tag Demonstrationen und Kundgebungen.|Сегодня профсоюзы проводят в этот день демонстрации и митинги.|Сьогодні профспілки проводять цього дня демонстрації та мітинги.|واليوم تنظم النقابات في هذا اليوم مظاهرات وتجمعات.'''),
     ]),
    ('christi-himmelfahrt', ('easter', 39),
     'Christi Himmelfahrt|Вознесение Господне|Вознесіння Господнє|عيد الصعود',
     ALL,
     [BUNDESBANK, ('kirche', 'Evangelisch.de · Christi Himmelfahrt', 'https://www.evangelisch.de/themen/christi-himmelfahrt'),
      ('vatertag', 'Evangelisch.de · Vatertag', 'https://www.evangelisch.de/themen/vatertag')], [
         ('kirche', '''Christi Himmelfahrt ist 39 Tage nach Ostern und immer an einem Donnerstag.|Вознесение — через 39 дней после Пасхи и всегда в четверг.|Вознесіння — через 39 днів після Великодня і завжди в четвер.|يأتي عيد الصعود بعد الفصح بتسعة وثلاثين يومًا، ويوافق دائمًا يوم خميس.
Christen feiern, dass Jesus zu Gott in den Himmel zurückgekehrt ist.|Христиане празднуют возвращение Иисуса к Богу на небо.|Християни святкують повернення Ісуса до Бога на небо.|يحتفل المسيحيون بعودة يسوع إلى الله في السماء.'''),
         ('bundesbank', '''Der Tag ist in ganz Deutschland ein gesetzlicher Feiertag.|Этот день — официальный выходной во всей Германии.|Цей день — офіційний вихідний в усій Німеччині.|هذا اليوم عطلة رسمية في جميع أنحاء ألمانيا.'''),
         ('vatertag', '''Viele Menschen kennen den Tag auch als Vatertag.|Многие знают этот день и как День отца.|Багато хто знає цей день і як День батька.|ويعرف كثيرون هذا اليوم أيضًا باسم يوم الأب.
Dann ziehen oft Gruppen von Männern mit einem Bollerwagen durch die Natur.|Тогда группы мужчин часто отправляются на природу с ручной тележкой.|Тоді групи чоловіків часто вирушають на природу з ручним візком.|وفيه تخرج مجموعات من الرجال غالبًا إلى الطبيعة ومعهم عربة يد.'''),
     ]),
    ('pfingstsonntag', ('easter', 49),
     'Pfingsten|Троица (Пятидесятница)|Трійця (Пʼятидесятниця)|عيد العنصرة',
     ALL,
     [('kirche', 'Evangelisch.de · Was ist Pfingsten?', 'https://www.evangelisch.de/inhalte/121514/31-05-2020/was-ist-pfingsten'), BRANDENBURG], [
         ('kirche', '''Pfingsten feiern Christen 50 Tage nach Ostern.|Троицу христиане празднуют через 50 дней после Пасхи.|Трійцю християни святкують через 50 днів після Великодня.|يحتفل المسيحيون بعيد العنصرة بعد الفصح بخمسين يومًا.
Sie erinnern an den Heiligen Geist, der zu den Jüngern von Jesus kam.|Они вспоминают, как Святой Дух сошёл на учеников Иисуса.|Вони згадують, як Святий Дух зійшов на учнів Ісуса.|ويتذكرون حلول الروح القدس على تلاميذ يسوع.
Deshalb nennt man Pfingsten auch den Geburtstag der Kirche.|Поэтому Троицу называют и днём рождения Церкви.|Тому Трійцю називають і днем народження Церкви.|لذلك يُسمّى عيد العنصرة أيضًا عيد ميلاد الكنيسة.'''),
         ('brandenburg', '''Der Pfingstsonntag ist ohnehin ein Sonntag und damit frei.|Троицкое воскресенье — и так воскресенье, то есть выходной.|Трійцька неділя — і так неділя, тобто вихідний.|أحد العنصرة يوم أحد في كل الأحوال، أي يوم عطلة.
Brandenburg nennt ihn in seinem Feiertagsgesetz trotzdem ausdrücklich als gesetzlichen Feiertag.|Но Бранденбург прямо называет его официальным праздником в своём законе о праздниках.|Але Бранденбург прямо називає його офіційним святом у своєму законі про свята.|ومع ذلك تنص ولاية براندنبورغ صراحةً في قانون العطلات على أنه عطلة رسمية.'''),
     ]),
    ('pfingstmontag', ('easter', 50),
     'Pfingstmontag|Троицкий понедельник|Трійцький понеділок|اثنين العنصرة',
     ALL,
     [BUNDESBANK, ('kirche', 'Evangelisch.de · Pfingsten', 'https://www.evangelisch.de/themen/pfingsten')], [
         ('bundesbank', '''Der Montag nach Pfingsten ist in ganz Deutschland ein gesetzlicher Feiertag.|Понедельник после Троицы — официальный выходной во всей Германии.|Понеділок після Трійці — офіційний вихідний в усій Німеччині.|يوم الاثنين الذي يلي عيد العنصرة عطلة رسمية في جميع أنحاء ألمانيا.
Zusammen mit dem Sonntag entsteht so ein langes Wochenende.|Вместе с воскресеньем получаются длинные выходные.|Разом із неділею виходять довгі вихідні.|ومع يوم الأحد تتكوّن بذلك عطلة نهاية أسبوع طويلة.'''),
         ('kirche', '''In vielen Kirchen gibt es an beiden Tagen Gottesdienste.|Во многих церквях в оба дня проходят богослужения.|У багатьох церквах обидва дні відбуваються богослужіння.|تُقام في كنائس كثيرة قداديس في اليومين كليهما.'''),
     ]),
    ('mariae-himmelfahrt', (8, 15),
     'Mariä Himmelfahrt|Успение Богородицы|Успіння Богородиці|عيد انتقال العذراء مريم',
     'Германия · Саар и часть Баварии|Німеччина · Саар і частина Баварії|ألمانيا · سارلاند وجزء من بافاريا',
     [BUNDESBANK, ('gesetz', 'Bayerisches Feiertagsgesetz · Art. 1', 'https://www.gesetze-bayern.de/Content/Document/BayFTG-1'),
      ('kraeuter', 'Evangelisch.de · Die Weihe von Kräutern an Mariä Himmelfahrt', 'https://www.evangelisch.de/inhalte/87521/15-08-2013/die-weihe-von-kraeutern-mariae-himmelfahrt')], [
         ('bundesbank,gesetz', '''Am 15. August ist Mariä Himmelfahrt im Saarland ein gesetzlicher Feiertag.|15 августа Успение Богородицы — официальный выходной в Сааре.|15 серпня Успіння Богородиці — офіційний вихідний у Саарі.|عيد انتقال العذراء في الخامس عشر من أغسطس عطلة رسمية في سارلاند.
In Bayern gilt das in Gemeinden mit überwiegend katholischer Bevölkerung.|В Баварии — в общинах, где большинство жителей католики.|У Баварії — у громадах, де більшість мешканців католики.|وفي بافاريا يسري ذلك في البلديات التي يغلب على سكانها الكاثوليك.'''),
         ('kraeuter', '''Katholiken feiern, dass Maria, die Mutter von Jesus, in den Himmel aufgenommen wurde.|Католики празднуют взятие на небо Марии, матери Иисуса.|Католики святкують взяття на небо Марії, матері Ісуса.|يحتفل الكاثوليك بانتقال مريم، أم يسوع، إلى السماء.
Viele Menschen bringen an diesem Tag einen Strauß aus Kräutern in die Kirche.|Многие приносят в этот день в церковь букет из трав.|Багато хто приносить цього дня до церкви букет із трав.|يحمل كثيرون في هذا اليوم باقة من الأعشاب إلى الكنيسة.
Im Gottesdienst werden die Kräuter gesegnet.|Во время службы травы освящают.|Під час служби трави освячують.|وتُبارَك الأعشاب خلال القداس.'''),
     ]),
    ('weltkindertag', (9, 20),
     'Weltkindertag|Всемирный день ребёнка|Всесвітній день дитини|اليوم العالمي للطفل',
     'Германия · Тюрингия|Німеччина · Тюрингія|ألمانيا · تورينغن',
     [BUNDESBANK, ('landtag', 'Thüringer Landtag · Weltkindertag als gesetzlicher Feiertag', 'https://parldok.thueringer-landtag.de/ParlDok/dokument/68329/drittes_gesetz_zur_aenderung_des_thueringer_feier_und_gedenktagsgesetzes_einfuehrung_des_weltkindertages_als_gesetzlichen_feiertag.pdf')], [
         ('bundesbank', '''Der 20. September ist in Thüringen ein gesetzlicher Feiertag.|20 сентября — официальный выходной в Тюрингии.|20 вересня — офіційний вихідний у Тюрингії.|العشرون من سبتمبر عطلة رسمية في تورينغن.
Kein anderes Bundesland hat an diesem Tag frei.|Ни в одной другой федеральной земле этот день не выходной.|У жодній іншій федеральній землі цей день не вихідний.|ولا توجد ولاية اتحادية أخرى تعطّل في هذا اليوم.'''),
         ('landtag', '''Der Landtag hat den Weltkindertag 2019 zum Feiertag gemacht.|Ландтаг сделал Всемирный день ребёнка праздником в 2019 году.|Ландтаг зробив Всесвітній день дитини святом у 2019 році.|جعل برلمان الولاية اليوم العالمي للطفل عطلة رسمية عام 2019.
Der Tag soll an die Rechte von Kindern erinnern.|Этот день должен напоминать о правах детей.|Цей день має нагадувати про права дітей.|والهدف من هذا اليوم التذكير بحقوق الأطفال.'''),
     ]),
    ('allerheiligen', (11, 1),
     'Allerheiligen|День всех святых|День усіх святих|عيد جميع القديسين',
     'Германия · пять земель|Німеччина · пʼять земель|ألمانيا · خمس ولايات',
     [BUNDESBANK, ('zdf', 'ZDFheute · Allerheiligen und Allerseelen', 'https://www.zdfheute.de/panorama/allerheiligen-allerseelen-feiertag-100.html')], [
         ('bundesbank', '''Allerheiligen ist in Baden-Württemberg, Bayern, Nordrhein-Westfalen, Rheinland-Pfalz und im Saarland ein gesetzlicher Feiertag.|День всех святых — официальный выходной в Баден-Вюртемберге, Баварии, Северном Рейне — Вестфалии, Рейнланд-Пфальце и Сааре.|День усіх святих — офіційний вихідний у Баден-Вюртемберзі, Баварії, Північному Рейні — Вестфалії, Рейнланд-Пфальці та Саарі.|عيد جميع القديسين عطلة رسمية في بادن-فورتمبيرغ وبافاريا وشمال الراين-وستفاليا وراينلاند-بفالتس وسارلاند.'''),
         ('zdf', '''Katholiken erinnern an diesem Tag an alle Heiligen.|В этот день католики вспоминают всех святых.|Цього дня католики згадують усіх святих.|يتذكر الكاثوليك في هذا اليوم جميع القديسين.
Viele Familien besuchen die Gräber ihrer Verstorbenen und zünden dort Kerzen an.|Многие семьи приходят на могилы умерших близких и зажигают там свечи.|Багато родин приходять на могили померлих рідних і запалюють там свічки.|تزور عائلات كثيرة قبور موتاها وتشعل عندها الشموع.
Am 2. November folgt Allerseelen, der Gedenktag für alle Toten.|2 ноября следует День поминовения всех усопших.|2 листопада настає День поминання всіх померлих.|وفي الثاني من نوفمبر يأتي يوم ذكرى جميع الموتى.'''),
     ]),
    ('heiligabend', (12, 24),
     'Heiligabend|Сочельник|Святвечір|ليلة الميلاد',
     CUSTOM,
     [BUNDESBANK, ('heiligabend', 'Evangelisch.de · Heiligabend', 'https://www.evangelisch.de/themen/heiligabend')], [
         ('bundesbank', '''Der 24. Dezember ist kein gesetzlicher Feiertag.|24 декабря — не официальный выходной.|24 грудня — не офіційний вихідний.|الرابع والعشرون من ديسمبر ليس عطلة رسمية.
Die Bundesbank hat an diesem Tag trotzdem geschlossen.|Тем не менее Бундесбанк в этот день закрыт.|Проте Бундесбанк цього дня зачинений.|ومع ذلك يغلق البنك المركزي الألماني أبوابه في هذا اليوم.'''),
         ('heiligabend', '''Für viele Familien ist es der wichtigste Abend des Jahres.|Для многих семей это самый важный вечер года.|Для багатьох родин це найважливіший вечір року.|إنها بالنسبة لعائلات كثيرة أهم أمسية في السنة.
Viele gehen am Abend in die Kirche.|Многие вечером идут в церковь.|Багато хто ввечері йде до церкви.|يذهب كثيرون مساءً إلى الكنيسة.
Danach gibt es unter dem Weihnachtsbaum die Geschenke.|Потом под ёлкой дарят подарки.|Потім під ялинкою дарують подарунки.|ثم تُوزَّع الهدايا تحت شجرة الميلاد.'''),
     ]),
    ('weihnachten', (12, 25),
     'Erster Weihnachtstag|Рождество, первый день|Різдво, перший день|عيد الميلاد، اليوم الأول',
     ALL,
     [BUNDESBANK, WEIHNACHTEN], [
         ('bundesbank', '''Der 25. und der 26. Dezember sind in ganz Deutschland gesetzliche Feiertage.|25 и 26 декабря — официальные выходные во всей Германии.|25 і 26 грудня — офіційні вихідні в усій Німеччині.|الخامس والعشرون والسادس والعشرون من ديسمبر عطلتان رسميتان في جميع أنحاء ألمانيا.'''),
         ('weihnachten', '''An Weihnachten feiern Christen die Geburt von Jesus.|На Рождество христиане празднуют рождение Иисуса.|На Різдво християни святкують народження Ісуса.|يحتفل المسيحيون في عيد الميلاد بميلاد يسوع.
Viele Familien essen am ersten Weihnachtstag zusammen.|Многие семьи в первый день Рождества собираются за общим столом.|Багато родин у перший день Різдва збираються за спільним столом.|تجتمع عائلات كثيرة على المائدة في اليوم الأول من عيد الميلاد.'''),
     ]),
    ('zweiter-weihnachtstag', (12, 26),
     'Zweiter Weihnachtstag|Второй день Рождества|Другий день Різдва|اليوم الثاني من عيد الميلاد',
     ALL,
     [BUNDESBANK, WEIHNACHTEN], [
         ('bundesbank', '''Auch der 26. Dezember ist in ganz Deutschland ein gesetzlicher Feiertag.|26 декабря тоже официальный выходной во всей Германии.|26 грудня теж офіційний вихідний в усій Німеччині.|السادس والعشرون من ديسمبر أيضًا عطلة رسمية في جميع أنحاء ألمانيا.'''),
         ('weihnachten', '''Viele Menschen besuchen an diesem Tag Verwandte und Freunde.|Многие в этот день ходят в гости к родственникам и друзьям.|Багато хто цього дня ходить у гості до родичів і друзів.|يزور كثيرون في هذا اليوم أقاربهم وأصدقاءهم.'''),
     ]),
    ('silvester', (12, 31),
     'Silvester|Канун Нового года|Переддень Нового року|ليلة رأس السنة',
     CUSTOM,
     [BUNDESBANK, ('silvester', 'Evangelisch.de · Silvester', 'https://www.evangelisch.de/themen/silvester'), FEUERWERK], [
         ('bundesbank', '''Der 31. Dezember ist kein gesetzlicher Feiertag.|31 декабря — не официальный выходной.|31 грудня — не офіційний вихідний.|الحادي والثلاثون من ديسمبر ليس عطلة رسمية.'''),
         ('silvester', '''Der Tag hat seinen Namen von Papst Silvester, der am 31. Dezember 335 gestorben ist.|Название дня связано с папой Сильвестром, который умер 31 декабря 335 года.|Назва дня повʼязана з папою Сильвестром, який помер 31 грудня 335 року.|يحمل هذا اليوم اسم البابا سيلفستر الذي توفي في الحادي والثلاثين من ديسمبر عام 335.
Um Mitternacht stoßen viele Menschen mit Sekt an.|В полночь многие чокаются игристым вином.|Опівночі багато хто цокається ігристим вином.|عند منتصف الليل يرفع كثيرون كؤوس النبيذ الفوّار.'''),
         ('feuerwerk', '''Am 31. Dezember dürfen Erwachsene Feuerwerk abbrennen.|31 декабря взрослым разрешено запускать фейерверки.|31 грудня дорослим дозволено запускати феєрверки.|يُسمح للبالغين في الحادي والثلاثين من ديسمبر بإطلاق الألعاب النارية.'''),
     ]),
    ('rosenmontag', ('easter', -48),
     'Rosenmontag|Розовый понедельник, карнавал|Трояндовий понеділок, карнавал|اثنين الورود، الكرنفال',
     'Германия · Рейнская область и другие регионы, не выходной|Німеччина · Рейнська область та інші регіони, не вихідний|ألمانيا · منطقة الراين ومناطق أخرى، وليس يوم عطلة',
     [('unesco', 'Deutsche UNESCO-Kommission · Rheinischer Karneval', 'https://www.unesco.de/staette/rheinischer-karneval-mit-all-seinen-lokalen-varianten/'), BUNDESBANK], [
         ('unesco', '''Der Rosenmontag ist der Höhepunkt des Karnevals.|Розовый понедельник — кульминация карнавала.|Трояндовий понеділок — кульмінація карнавалу.|اثنين الورود هو ذروة الكرنفال.
In Köln, Düsseldorf, Bonn und Aachen ziehen große Umzüge durch die Straßen.|В Кёльне, Дюссельдорфе, Бонне и Ахене по улицам идут большие шествия.|У Кельні, Дюссельдорфі, Бонні та Ахені вулицями йдуть великі ходи.|في كولونيا ودوسلدورف وبون وآخن تجوب مواكب كبيرة الشوارع.
Die Menschen tragen Kostüme und feiern zusammen.|Люди надевают костюмы и празднуют вместе.|Люди вдягають костюми й святкують разом.|يرتدي الناس الأزياء التنكرية ويحتفلون معًا.
Der Rheinische Karneval gehört seit 2014 zum Immateriellen Kulturerbe in Deutschland.|С 2014 года Рейнский карнавал входит в список нематериального культурного наследия Германии.|З 2014 року Рейнський карнавал входить до переліку нематеріальної культурної спадщини Німеччини.|منذ عام 2014 أصبح كرنفال الراين جزءًا من التراث الثقافي غير المادي في ألمانيا.'''),
         ('bundesbank', '''Der Rosenmontag ist aber kein gesetzlicher Feiertag.|Но Розовый понедельник — не официальный выходной.|Але Трояндовий понеділок — не офіційний вихідний.|لكن اثنين الورود ليس عطلة رسمية.'''),
     ]),
    ('muttertag', ('weekday', 5, 2),
     'Muttertag|День матери|День матері|عيد الأم',
     CUSTOM,
     [('muttertag', 'Evangelisch.de · Muttertag', 'https://www.evangelisch.de/themen/muttertag')], [
         ('muttertag', '''Der Muttertag ist in Deutschland immer am zweiten Sonntag im Mai.|В Германии День матери всегда во второе воскресенье мая.|У Німеччині День матері завжди в другу неділю травня.|يحل عيد الأم في ألمانيا دائمًا في الأحد الثاني من مايو.
Kinder schenken ihren Müttern Blumen, Karten oder etwas Selbstgemachtes.|Дети дарят мамам цветы, открытки или что-то сделанное своими руками.|Діти дарують мамам квіти, листівки або щось зроблене власноруч.|يهدي الأطفال أمهاتهم الزهور أو البطاقات أو شيئًا صنعوه بأيديهم.
In Deutschland feiert man den Tag seit 1923.|В Германии этот день отмечают с 1923 года.|У Німеччині цей день відзначають із 1923 року.|يُحتفل بهذا اليوم في ألمانيا منذ عام 1923.'''),
     ]),
    ('erntedank', ('weekday', 10, 1),
     'Erntedankfest|Праздник урожая|Свято врожаю|عيد الشكر على الحصاد',
     CHURCH,
     [('ernte', 'Sonntagsblatt · Warum feiern wir das Erntedankfest?', 'https://www.sonntagsblatt.de/artikel/basiswissen-christentum/glaube/warum-feiern-wir-das-erntedankfest')], [
         ('ernte', '''Das Erntedankfest feiern die Kirchen am ersten Sonntag im Oktober.|Праздник урожая церкви отмечают в первое воскресенье октября.|Свято врожаю церкви відзначають у першу неділю жовтня.|تحتفل الكنائس بعيد الشكر على الحصاد في الأحد الأول من أكتوبر.
Die Menschen danken Gott für die Ernte.|Люди благодарят Бога за урожай.|Люди дякують Богові за врожай.|يشكر الناس الله على الحصاد.
In den Kirchen liegen dann Obst, Gemüse und Brot vor dem Altar.|В церквях перед алтарём тогда лежат фрукты, овощи и хлеб.|У церквах перед вівтарем тоді лежать фрукти, овочі й хліб.|وتوضع حينها في الكنائس فواكه وخضروات وخبز أمام المذبح.
Oft hängt dort auch eine Erntekrone aus Getreide.|Часто там висит и венок урожая из колосьев.|Часто там висить і вінок урожаю з колосся.|وغالبًا ما يُعلَّق هناك أيضًا تاج الحصاد المصنوع من سنابل الحبوب.'''),
     ]),
    ('martinstag', (11, 11),
     'Martinstag|День святого Мартина|День святого Мартина|عيد القديس مارتن',
     CUSTOM,
     [('martin', 'Evangelisch.de · Sankt Martin: Laternelaufen und knusprige Gänse', 'https://www.evangelisch.de/inhalte/102385/10-11-2010/sankt-martin-laternelaufen-und-knusprige-gaense')], [
         ('martin', '''Martin war ein römischer Soldat.|Мартин был римским солдатом.|Мартин був римським солдатом.|كان مارتن جنديًا رومانيًا.
Nach der Legende teilte er seinen Mantel mit einem armen Mann, der fror.|По легенде он разделил свой плащ с бедняком, который мёрз.|За легендою він поділився своїм плащем із бідняком, який мерз.|وتقول الأسطورة إنه تقاسم معطفه مع رجل فقير كان يرتجف من البرد.
Am 11. November gehen Kinder am Abend mit Laternen durch die Straßen.|11 ноября вечером дети идут по улицам с фонариками.|11 листопада ввечері діти йдуть вулицями з ліхтариками.|في مساء الحادي عشر من نوفمبر يسير الأطفال في الشوارع حاملين الفوانيس.
Dabei singen sie Martinslieder.|При этом они поют песни о святом Мартине.|При цьому вони співають пісні про святого Мартина.|ويغنّون في أثناء ذلك أغاني القديس مارتن.
Viele Familien essen an diesem Tag eine Martinsgans.|Многие семьи едят в этот день мартинского гуся.|Багато родин їдять цього дня мартинського гуся.|تأكل عائلات كثيرة في هذا اليوم إوزة القديس مارتن.'''),
     ]),
    ('volkstrauertag', ('repentance', -3),
     'Volkstrauertag|День народной скорби|День народної скорботи|يوم الحداد الوطني',
     'Германия · день памяти, не выходной|Німеччина · день памʼяті, не вихідний|ألمانيا · يوم ذكرى، وليس يوم عطلة',
     [('volksbund', 'Volksbund Deutsche Kriegsgräberfürsorge · Volkstrauertag', 'https://www.volksbund.de/erinnern-gedenken/volkstrauertag')], [
         ('volksbund', '''Der Volkstrauertag ist zwei Sonntage vor dem ersten Advent.|День народной скорби — за два воскресенья до первого Адвента.|День народної скорботи — за дві неділі до першого Адвенту.|يأتي يوم الحداد الوطني قبل الأحد الأول من زمن المجيء بأسبوعين.
An diesem Tag erinnert man an die Opfer von Krieg und Gewalt.|В этот день вспоминают жертв войн и насилия.|Цього дня згадують жертв війни та насильства.|يُستذكر في هذا اليوم ضحايا الحرب والعنف.
Auf Friedhöfen und an Denkmälern gibt es Gedenkfeiern.|На кладбищах и у памятников проходят траурные церемонии.|На цвинтарях і біля памʼятників відбуваються жалобні церемонії.|تُقام مراسم إحياء الذكرى في المقابر وعند النصب التذكارية.
Die zentrale Gedenkstunde findet im Deutschen Bundestag statt.|Главная траурная церемония проходит в Бундестаге.|Головна жалобна церемонія відбувається в Бундестазі.|وتُقام مراسم الذكرى الرئيسية في البوندستاغ الألماني.'''),
     ]),
    ('totensonntag', ('repentance', 4),
     'Totensonntag|Воскресенье поминовения усопших|Неділя поминання померлих|أحد ذكرى الموتى',
     CHURCH,
     [('kirche', 'Evangelisch.de · Der Ewigkeits- oder Totensonntag', 'https://www.evangelisch.de/inhalte/128613/20-11-2015/der-ewigkeits-oder-totensonntag')], [
         ('kirche', '''Der Totensonntag ist der letzte Sonntag vor dem ersten Advent.|Воскресенье поминовения усопших — последнее воскресенье перед первым Адвентом.|Неділя поминання померлих — остання неділя перед першим Адвентом.|أحد ذكرى الموتى هو آخر أحد قبل الأحد الأول من زمن المجيء.
Evangelische Christen nennen ihn auch Ewigkeitssonntag.|Протестанты называют его также Воскресеньем вечности.|Протестанти називають його також Неділею вічності.|ويسمّيه المسيحيون البروتستانت أيضًا أحد الأبدية.
Sie erinnern an die Verstorbenen und besuchen die Gräber.|Они вспоминают умерших и приходят на их могилы.|Вони згадують померлих і приходять на їхні могили.|يتذكرون موتاهم ويزورون قبورهم.
Der preußische König Friedrich Wilhelm III. führte den Gedenktag 1816 ein.|Этот день памяти ввёл в 1816 году прусский король Фридрих Вильгельм III.|Цей день памʼяті запровадив 1816 року пруський король Фрідріх Вільгельм III.|أقرّ ملك بروسيا فريدريش فيلهلم الثالث يوم الذكرى هذا عام 1816.'''),
     ]),
    ('erster-advent', ('repentance', 11),
     'Erster Advent|Первое воскресенье Адвента|Перша неділя Адвенту|الأحد الأول من زمن المجيء',
     CHURCH,
     [('advent', 'Evangelisch.de · Advent', 'https://www.evangelisch.de/themen/advent')], [
         ('advent', '''Der erste Advent ist der vierte Sonntag vor Weihnachten.|Первый Адвент — четвёртое воскресенье перед Рождеством.|Перший Адвент — четверта неділя перед Різдвом.|الأحد الأول من زمن المجيء هو الأحد الرابع قبل عيد الميلاد.
Mit ihm beginnt das neue Kirchenjahr.|С него начинается новый церковный год.|З нього починається новий церковний рік.|ومعه تبدأ السنة الكنسية الجديدة.
Viele Familien haben einen Adventskranz mit vier Kerzen.|У многих семей есть адвентский венок с четырьмя свечами.|У багатьох родин є адвентовий вінок із чотирма свічками.|لدى عائلات كثيرة إكليل المجيء بأربع شموع.
An jedem Sonntag im Advent zündet man eine Kerze mehr an.|Каждое воскресенье Адвента зажигают на одну свечу больше.|Щонеділі Адвенту запалюють на одну свічку більше.|وفي كل أحد من زمن المجيء تُضاء شمعة إضافية.
Kinder öffnen jeden Tag ein Türchen im Adventskalender.|Дети каждый день открывают окошко в адвентском календаре.|Діти щодня відкривають віконце в адвентовому календарі.|يفتح الأطفال كل يوم نافذة صغيرة في تقويم المجيء.'''),
     ]),
    ('nikolaus', (12, 6),
     'Nikolaustag|День святого Николая|День святого Миколая|عيد القديس نيقولاوس',
     CUSTOM,
     [('nikolaus', 'Evangelisch.de · Das wissen wir über den Nikolaus', 'https://www.evangelisch.de/inhalte/193863/05-12-2021/das-wissen-wir-ueber-den-nikolaus')], [
         ('nikolaus', '''Am Abend des 5. Dezember stellen Kinder ihre Stiefel vor die Tür.|Вечером 5 декабря дети выставляют свои сапожки за дверь.|Увечері 5 грудня діти виставляють свої чобітки за двері.|في مساء الخامس من ديسمبر يضع الأطفال أحذيتهم أمام الباب.
In der Nacht füllt der Nikolaus sie mit Süßigkeiten und kleinen Geschenken.|Ночью Николай наполняет их сладостями и маленькими подарками.|Уночі Миколай наповнює їх солодощами й маленькими подарунками.|وفي الليل يملؤها القديس نيقولاوس بالحلوى والهدايا الصغيرة.
Der Brauch geht auf den Bischof Nikolaus von Myra zurück.|Обычай восходит к епископу Николаю Мирликийскому.|Звичай походить від єпископа Миколая Мирлікійського.|ويعود هذا التقليد إلى الأسقف نيقولاوس أسقف ميرا.
Nach der Legende half er heimlich einer armen Familie.|По легенде он тайно помог бедной семье.|За легендою він таємно допоміг бідній родині.|وتقول الأسطورة إنه ساعد سرًا عائلة فقيرة.'''),
     ]),
]

EVENTS += [
    ('valentinstag', (2, 14),
     'Valentinstag|День святого Валентина|День святого Валентина|عيد الحب',
     CUSTOM,
     [('valentin', 'Evangelisch.de · Valentinstag', 'https://www.evangelisch.de/themen/valentinstag')], [
         ('valentin', '''Der 14. Februar ist der Tag der Verliebten.|14 февраля — день влюблённых.|14 лютого — день закоханих.|الرابع عشر من فبراير هو يوم العشاق.
Der Name kommt vom heiligen Bischof Valentin.|Название происходит от святого епископа Валентина.|Назва походить від святого єпископа Валентина.|يأتي الاسم من القديس الأسقف فالنتين.
Paare schenken sich Blumen, Schokolade oder Parfüm.|Пары дарят друг другу цветы, шоколад или духи.|Пари дарують одне одному квіти, шоколад або парфуми.|يتبادل الأزواج الزهور أو الشوكولاتة أو العطور.
Manche Kirchen bieten an diesem Tag einen Segen für Paare an.|Некоторые церкви в этот день предлагают парам благословение.|Деякі церкви цього дня пропонують парам благословення.|تقدّم بعض الكنائس في هذا اليوم مباركة للأزواج.
Ein gesetzlicher Feiertag ist der Valentinstag nicht.|Официальным выходным День святого Валентина не является.|Офіційним вихідним День святого Валентина не є.|عيد الحب ليس عطلة رسمية.'''),
     ]),
    ('halloween', (10, 31),
     'Halloween|Хэллоуин|Гелловін|الهالوين',
     CUSTOM,
     [('halloween', 'Evangelisch.de · Halloween', 'https://www.evangelisch.de/themen/halloween')], [
         ('halloween', '''Halloween hat seinen Ursprung im Fest Samhain der Kelten in Irland.|Хэллоуин происходит от кельтского праздника Самайн в Ирландии.|Гелловін походить від кельтського свята Самайн в Ірландії.|يعود أصل الهالوين إلى عيد سَوين لدى الكلت في أيرلندا.
Am Abend des 31. Oktober gehen Kinder verkleidet von Tür zu Tür.|Вечером 31 октября дети в костюмах ходят от двери к двери.|Увечері 31 жовтня діти в костюмах ходять від дверей до дверей.|في مساء الحادي والثلاثين من أكتوبر يطوف الأطفال متنكرين من باب إلى باب.
Sie rufen „Süßes oder Saures!“ und bekommen Süßigkeiten.|Они кричат «Сладость или гадость!» и получают сладости.|Вони вигукують «Солодощі або капость!» і отримують солодощі.|يهتفون «حلوى أو خدعة!» ويحصلون على الحلوى.
Zur Dekoration gehören Kürbisse mit Gesichtern.|Украшения — тыквы с вырезанными лицами.|Прикраси — гарбузи з вирізаними обличчями.|ومن الزينة اليقطين المحفور على شكل وجوه.
Am selben Tag ist in Deutschland auch der Reformationstag.|В тот же день в Германии отмечают и День Реформации.|Того ж дня в Німеччині відзначають і День Реформації.|وفي اليوم نفسه يحل في ألمانيا أيضًا يوم الإصلاح الديني.
Manche Gemeinden feiern deshalb am Abend eine Churchnight in der Kirche.|Поэтому некоторые общины вечером устраивают в церкви «Ночь в церкви».|Тому деякі громади ввечері влаштовують у церкві «Ніч у церкві».|لذلك تقيم بعض الأبرشيات مساءً «ليلة الكنيسة» في كنائسها.'''),
     ]),
]

# Шапка главной в день праздника: картинка (icons/holidays.svg) и приветствие.
# Без приветствия остаётся обычное «Guten Morgen!»: в дни памяти и там, где
# поздравляют не всех (Muttertag, Internationaler Frauentag).
FEASTS = {
    'neujahr': ('clover', 'Frohes neues Jahr!'),
    'dreikoenige': ('crown', ''),
    'valentinstag': ('heart', ''),
    'rosenmontag': ('jester', 'Helau und Alaaf!'),
    'frauentag': ('tulip', ''),
    'karfreitag': ('cross', ''),
    'ostern': ('egg', 'Frohe Ostern!'),
    'ostermontag': ('bunny', 'Frohe Ostern!'),
    'tag-der-arbeit': ('maypole', ''),
    'muttertag': ('herbs', ''),
    'christi-himmelfahrt': ('ascension', ''),
    'pfingstsonntag': ('peony', 'Frohe Pfingsten!'),
    'pfingstmontag': ('birch', 'Frohe Pfingsten!'),
    'fronleichnam': ('chalice', ''),
    'bundesfeier': ('swiss-lantern', ''),
    'augsburger-friedensfest': ('dove', ''),
    'mariae-himmelfahrt': ('herbs', ''),
    'weltkindertag': ('balloons', ''),
    'deutsche-einheit-tag': ('gate', ''),
    'erntedank': ('wheat', ''),
    'nationalfeiertag-oesterreich': ('austria', ''),
    'reformationstag': ('thesis', ''),
    'halloween': ('pumpkin', ''),
    'allerheiligen': ('grave-light', ''),
    'martinstag': ('lantern', ''),
    'volkstrauertag': ('wreath', ''),
    'buss-und-bettag': ('candle', ''),
    'totensonntag': ('candle', ''),
    'erster-advent': ('advent', ''),
    'nikolaus': ('boot', ''),
    'heiligabend': ('star', 'Frohe Weihnachten!'),
    'weihnachten': ('star', 'Frohe Weihnachten!'),
    'zweiter-weihnachtstag': ('star', 'Frohe Weihnachten!'),
    'silvester': ('fireworks', 'Guten Rutsch!'),
}
