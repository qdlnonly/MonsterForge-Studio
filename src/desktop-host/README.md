# MonsterForge · Windows x64

Сборка работает на Windows x64 с .NET Framework 4.6.2 или новее и Microsoft Edge WebView2 Runtime. Вводить команды можно из корня проекта в PowerShell.

```powershell
& ./src/desktop-host/build.ps1
```

Для сборки нужны встроенный компилятор Framework64 и пакет Microsoft.Web.WebView2 версии 1.0.2903.40. При отсутствии локального nupkg скрипт обращается к официальному NuGet, проверяет SHA-256 и извлекает только загрузчик x64, две управляемые сборки и лицензионные файлы. Иконка app.ico подключается при её наличии.

Распространяйте папку dist целиком. Добавьте в неё собственный автономный index.html в UTF-8. DLL, WebView2-LICENSE.txt и WebView2-NOTICE.txt должны лежать рядом с MonsterForge.exe. Тестовые файлы, SDK и содержимое профиля в поставку не входят.

Окно загружает страницу с диска при каждом запуске. URL https://monsterforge.invalid/index.html служит постоянным адресом локального содержимого WebView2. Запрос перехватывается внутри процесса. Работа интерфейса не требует HTTP-сервера. Профиль хранится в %LOCALAPPDATA%\MonsterForge\WebView2, а localStorage остаётся доступным при обновлении или перемещении программы.

## Контракт страницы

* Для загрузки работает обычный input type="file". Для сохранения используйте Blob, URL.createObjectURL и программное нажатие ссылки с download. Рекомендуются application/octet-stream для .forge, audio/wav для .wav. Выдавайте Blob URL до начала скачивания и освобождайте после его завершения.
* Для каждого скачивания оболочка показывает отдельный системный диалог сохранения с проверкой расширения и подтверждением перезаписи. Дождитесь события forge-download на window. Поля detail.extension, detail.status, detail.name содержат расширение с точкой в нижнем регистре, результат saved, cancelled или error и имя файла без полного пути. Снимать признак несохранённых изменений следует после saved для соответствующей версии проекта.
* При закрытии окна нативная оболочка запрашивает переход на пустую страницу для вызова beforeunload. Обработчик страницы может вызвать event.preventDefault() и задать event.returnValue = "" при наличии несохранённых данных. Правила WebView2 предусматривают активацию пользователем для показа запроса.

## Несколько WAV за один выбор папки

При загрузке локального index.html оболочка задаёт `window.forgeBatchAvailable = true`. Подпишитесь на событие до отправки строки JSON. В `data` передайте содержимое всего WAV в Base64 без префикса URL.

```js
window.addEventListener("forge-wavs", ({detail}) => {
    const {status, count, folder, error} = detail;
    // saved, cancelled или error
});
window.chrome.webview.postMessage(JSON.stringify({
    type: "forge-wavs",
    files: [{name: "Дыхание.wav", data: base64Wav}]
}));
```

Оболочка принимает 1–64 файла до 20 секунд каждый. Поддержаны WAV PCM16 моно 24 кГц со стандартным заголовком 44 байта и тот же формат с одним полным циклом smpl от Seam.wav. В имени разрешён только файл с расширением .wav. Каталог выбирает пользователь. Если одноимённый файл существует, к имени добавляется номер в скобках. Весь пакет проверяется до записи. Если запись прервётся с ошибкой, count покажет число завершённых файлов, а folder укажет на папку с ними. Перед отправкой следующего пакета дождитесь результата предыдущего.

## Самопроверка

```powershell
& ./src/desktop-host/build.ps1 -SelfTest
$dir = (Resolve-Path src/desktop-host/test).Path
Start-Process -FilePath "$dir/MonsterForge.exe" -WindowStyle Hidden -WorkingDirectory $dir -Wait
Get-Content -LiteralPath "$dir/selftest.log" -Tail 36
```

Сборка для проверки использует отдельный профиль и локальную страницу SelfTest.html. Она автоматически выбирает тестовые пути и создаёт файлы с тестовыми байтами, включая .wav и .forge. Для пакетных запросов из тестовой страницы используется подпапка BatchWav рядом с тестовым EXE. Синтетический input проверяет передачу File в JavaScript. Настоящие системные диалоги открытия и сохранения нужно проверять отдельно.
