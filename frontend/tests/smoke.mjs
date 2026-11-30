import { chromium, expect } from "@playwright/test";

const base = process.env.UDYAM_TEST_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch({ channel: process.env.UDYAM_BROWSER || "chrome" });
try {
  const page = await browser.newPage({ viewport:{width:1440,height:960} });
  const demoLink = page.getByRole("main").getByRole("link",{name:"Try the demo",exact:true});
  await page.goto(base, {waitUntil:"domcontentloaded"});
  await expect(page.getByRole("heading",{name:"Run your shop in your own language."})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Your shop at a glance"})).toHaveCount(0);
  await expect(demoLink).toHaveAttribute("href","/demo");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link",{name:"Sample shop"})).toHaveAttribute("href","/demo");
  await footer.getByRole("link",{name:"Developers"}).click();
  await expect(page.getByRole("heading",{name:"Ritabrata Paul"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Ritabrata Paul on GitHub"})).toHaveAttribute("href","https://github.com/Ritabrata-Paul");
  await expect(page.getByRole("link",{name:"Srija Biswas on GitHub"})).toHaveAttribute("href","https://github.com/srijabiswas-01");
  await expect(page.getByRole("link",{name:"Payel Bag on GitHub"})).toHaveAttribute("href","https://github.com/payelbag23-code");
  await page.getByRole("banner").getByRole("link",{name:"UdyamVaani AI home"}).click();
  await expect(page).toHaveURL(new URL("/",base).href);
  await page.getByRole("link",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Sign in"})).toBeVisible();
  await page.goBack();
  await page.getByRole("link",{name:"Open your workspace"}).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole("heading",{name:"Open your shop"})).toBeVisible();
  await expect(page.getByText("Annapurna Kirana", {exact:true})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Your shop at a glance"})).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Sign in",exact:true})).toHaveCount(1);
  await expect(page.locator('a[href^="/demo"]')).toHaveCount(0);

  const authPage = await browser.newPage({viewport:{width:390,height:844}});
  await authPage.clock.install();
  const redirects = new Map();
  let resendRequests = 0;
  await authPage.route(/\/auth\/v1\/(signup|resend|recover)\b/, async route=>{
    const url = new URL(route.request().url());
    redirects.set(url.pathname.split("/").at(-1),url.searchParams.get("redirect_to"));
    if(url.pathname.endsWith("/resend") && ++resendRequests===2){
      await route.fulfill({status:429,json:{error_code:"over_email_send_rate_limit",msg:"email rate limit exceeded"}});
      return;
    }
    await route.fulfill({json:{id:"auth-link-test",email:"owner@example.com",app_metadata:{},user_metadata:{}}});
  });
  await authPage.goto(new URL("/#error=access_denied&error_code=otp_expired",base).href,{waitUntil:"domcontentloaded"});
  await expect(authPage).toHaveURL(new URL("/workspace",base).href);
  const authDialog = authPage.getByRole("dialog");
  await expect(authDialog.getByText(/This email link is invalid or has expired/)).toBeVisible();
  await authDialog.getByRole("button",{name:"Create an account"}).click();
  await authDialog.getByLabel("Email").fill("owner@example.com");
  await authDialog.getByLabel("Password").fill("temporary-test-password");
  await authDialog.getByRole("button",{name:"Create your account"}).click();
  await expect(authDialog.getByText("Check your email to confirm your account, then sign in.")).toBeVisible();
  await expect(authDialog).toHaveAccessibleName("Resend confirmation email");
  await expect(authDialog.getByLabel("Email")).toHaveValue("owner@example.com");
  const resend = authDialog.getByRole("button",{name:/Resend confirmation email/});
  await expect(resend).toBeDisabled();
  await authPage.clock.fastForward(61_000);
  await resend.click();
  await expect(authDialog.getByText("If confirmation is still needed, check your email for a new link.")).toBeVisible();
  await expect(resend).toBeDisabled();
  await authPage.clock.fastForward(61_000);
  await resend.click();
  await expect(authDialog.getByText("The email sending limit was reached. Try again later.")).toBeVisible();
  await authDialog.getByRole("button",{name:"Back to sign in"}).click();
  await authDialog.getByRole("button",{name:"Forgot password?"}).click();
  await authDialog.getByRole("button",{name:"Send reset link"}).click();
  await expect(authDialog.getByText("Check your email for a password reset link.")).toBeVisible();
  for(const name of ["signup","resend","recover"])expect(redirects.get(name)).toBe(new URL("/workspace",base).href);
  await authPage.close();
  console.log("Expired email links, signup, resend and password reset redirects passed.");

  await page.getByRole("link",{name:"UdyamVaani AI"}).click();
  await demoLink.click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByText("Sample data · Read-only")).toBeVisible();
  await expect(page.getByRole("heading",{name:"Your shop at a glance"})).toBeVisible();
  await expect(page.getByRole("button",{name:"New entry"})).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Demo account sign-in"})).toHaveCount(0);
  await page.getByRole("button",{name:"Help & about"}).click();
  await expect(page.getByRole("dialog").getByRole("link",{name:"Demo account sign-in"})).toHaveAttribute("href","/demo/accounts");
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.getByRole("button",{name:"Check rice stock"}).click();
  await page.getByText("Dictate with Wispr Flow",{exact:true}).click();
  const dictationField = page.getByRole("textbox",{name:"Business command"});
  await page.getByRole("button",{name:"Focus command field"}).click();
  await expect(dictationField).toBeFocused();
  await dictationField.fill("");
  await page.keyboard.insertText("How much rice is left?");
  await expect(dictationField).toHaveValue("How much rice is left?");
  await page.getByRole("button",{name:"Send command"}).click();
  await expect(page.getByText("You have 35 kg of Rice in stock.")).toBeVisible();
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.getByRole("button",{name:"Business insights",exact:true}).click();
  await page.getByRole("button",{name:"Run simulation"}).click();
  await expect(page.getByText("Lowest balance with purchase")).toBeVisible();
  await page.getByRole("link",{name:"UdyamVaani AI",exact:true}).click();
  await expect(page).toHaveURL(new URL("/",base).href);
  await demoLink.click();

  const localePage = await browser.newPage({viewport:{width:1440,height:960}});
  await localePage.goto(base+"/workspace#money",{waitUntil:"domcontentloaded"});
  await expect(localePage.getByRole("heading",{name:"Open your shop"})).toBeVisible();
  const portalLanguage = localePage.getByRole("combobox",{name:"Portal language"});
  await expect(portalLanguage.locator("option")).toHaveCount(23);
  const languageCodes = await portalLanguage.locator("option").evaluateAll(options=>options.map(option=>option.value));
  for (const code of languageCodes.filter(code=>code!=="en")) {
    await localePage.getByRole("combobox").selectOption(code);
    await expect(localePage.locator(".access-panel h1")).not.toHaveText("Open your shop");
  }
  await localePage.getByRole("combobox").selectOption("bn");
  await expect(localePage.getByRole("heading",{name:"আপনার দোকান খুলুন"})).toBeVisible();
  await localePage.getByRole("button",{name:"সাইন ইন",exact:true}).click();
  await expect(localePage.getByRole("dialog").getByLabel("ইমেইল")).toBeVisible();
  await localePage.reload({waitUntil:"domcontentloaded"});
  await expect(localePage.getByRole("combobox")).toHaveValue("bn");
  await localePage.goto(base+"/demo#money",{waitUntil:"domcontentloaded"});
  await expect(localePage.getByRole("button",{name:"বাকির খাতা"})).toHaveAttribute("aria-current","page");
  await localePage.getByRole("button",{name:"সারসংক্ষেপ"}).click();
  await expect(localePage.getByRole("heading",{name:"এক নজরে আপনার দোকান"})).toBeVisible();
  await localePage.getByRole("button",{name:"সেটিংস",exact:true}).click();
  await localePage.getByRole("main").getByRole("combobox").selectOption("hi");
  await expect(localePage.getByRole("heading",{name:"पोर्टल की भाषा"})).toBeVisible();
  await expect(localePage.getByRole("banner").getByRole("combobox")).toHaveValue("hi");
  console.log("All 23 portal language choices, Bengali sign-in, reload persistence, and settings passed.");

  const mobile = await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true});
  await mobile.goto(base+"/demo",{waitUntil:"domcontentloaded"});
  await expect(mobile.getByRole("heading",{name:"Your shop at a glance"})).toBeVisible();
  await mobile.getByRole("button",{name:"Open menu"}).click();
  await mobile.getByRole("button",{name:"Inventory",exact:true}).click();
  await expect(mobile.getByRole("heading",{name:"Inventory",exact:true})).toBeVisible();
  await expect(mobile.evaluate(()=>document.documentElement.scrollWidth)).resolves.toBe(390);

  if (process.env.UDYAM_TEST_MERCHANT_DEMO === "1") {
    const merchantPage = await browser.newPage({viewport:{width:390,height:844}});
    await merchantPage.goto(base,{waitUntil:"domcontentloaded"});
    await merchantPage.getByRole("main").getByRole("link",{name:"Merchant demo sign-in"}).click();
    await merchantPage.getByText("View demo email and password",{exact:true}).click();
    await expect(merchantPage.locator(".demo-credentials code")).toHaveCount(2);
    await expect(merchantPage.evaluate(()=>document.documentElement.scrollWidth)).resolves.toBe(390);
    await merchantPage.getByRole("button",{name:"Continue as demo merchant"}).click();
    await expect(merchantPage.getByRole("heading",{name:"Demo merchant"})).toBeVisible({timeout:80_000});
    await merchantPage.getByRole("link",{name:"Open merchant demo"}).click();
    await expect(merchantPage.getByText("Sample data · Read-only")).toBeVisible();
    await merchantPage.close();
    console.log("Public merchant demo sign-in and read-only sample shop passed.");
  }
  await mobile.getByRole("combobox").selectOption("ur");
  await expect(mobile.locator(".app-shell")).toHaveAttribute("dir","rtl");
  await mobile.locator(".mobile-menu").click();
  await expect(mobile.locator(".sidebar")).toHaveClass(/is-open/);
  await mobile.locator(".nav-link.active").click();
  await expect(mobile.evaluate(()=>document.documentElement.scrollWidth)).resolves.toBe(390);

  if (process.env.UDYAM_TEST_EMAIL && process.env.UDYAM_TEST_PASSWORD) {
    await page.getByRole("link",{name:"My shop"}).click();
    await expect(page.getByRole("heading",{name:"Open your shop"})).toBeVisible();
    let dashboardAttempts = 0;
    let releaseDashboard;
    const dashboardReady = new Promise(resolve => { releaseDashboard = resolve; });
    await page.route("**/api/udyam/business/dashboard", async route => {
      if (++dashboardAttempts === 1) {
        await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" });
        return;
      }
      await dashboardReady;
      await route.continue();
    });
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    const signIn = page.getByRole("dialog");
    await signIn.getByLabel("Email").fill(process.env.UDYAM_TEST_EMAIL);
    await signIn.getByLabel("Password").fill(process.env.UDYAM_TEST_PASSWORD);
    await signIn.getByRole("button",{name:"Sign in",exact:true}).click();
    try {
      await page.getByRole("button",{name:"Account settings"}).click();
      await expect(page.getByRole("heading",{name:"Account",exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"Voice input language"})).toBeVisible();
      await expect(page.getByText("Could not reach the shop service.",{exact:false})).toHaveCount(0);
      await expect.poll(()=>dashboardAttempts).toBeGreaterThanOrEqual(2);
    } finally {
      releaseDashboard();
    }
    const setup = page.getByRole("dialog",{name:"Set up your shop"});
    await expect(setup).toBeVisible({timeout:12000});
    await setup.getByLabel("Shop name").fill("Browser verification shop");
    await setup.getByRole("button",{name:"Create shop"}).click();
    await expect(setup).toBeHidden();
    await expect(page.getByRole("heading",{name:"Shop profile"})).toBeVisible();
    await page.getByRole("button",{name:"Inventory",exact:true}).click();
    await expect(page.getByText("No products to show.")).toBeVisible();
    await page.getByRole("button",{name:"Add product"}).click();
    await page.getByRole("dialog",{name:"Add product"}).getByRole("button",{name:"Enter manually"}).click();
    const product = page.getByRole("dialog",{name:"New entry"});
    await product.getByLabel("Product name",{exact:true}).fill("Rice");
    await product.getByLabel("Opening stock").fill("35");
    await product.getByLabel("Cost per unit").fill("37");
    await product.getByLabel("Selling price per unit").fill("50");
    await product.getByLabel("Other product names").fill("চাল");
    await product.getByRole("button",{name:"Review entry"}).click();
    await product.getByRole("button",{name:"Confirm and save"}).click();
    await expect(page.getByRole("row").filter({hasText:"Rice"}).getByRole("cell",{name:"35 kg",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Overview",exact:true}).click();
    await page.getByRole("combobox",{name:"Portal language"}).selectOption("bn");
    await page.getByRole("button",{name:"বিক্রি লিখুন",exact:true}).click();
    const voice = page.getByRole("dialog");
    const command = voice.getByRole("textbox",{name:"ব্যবসার নির্দেশ"});
    await command.fill("আজ দশ কেজি চাল বিক্রি করেছি, প্রতি কেজি পঞ্চাশ টাকা।");
    await voice.getByRole("button",{name:"নির্দেশ পাঠান"}).click();
    await expect(voice.getByText("নগদ, ইউপিআই, নাকি বাকিতে?")).toBeVisible({timeout:12000});
    await command.fill("নগদ");
    await voice.getByRole("button",{name:"নির্দেশ পাঠান"}).click();
    await expect(voice.getByRole("button",{name:"নিশ্চিত করে সংরক্ষণ করুন"})).toBeVisible({timeout:12000});
    await expect(voice.getByText("25 kg",{exact:true})).toBeVisible();
    await command.fill("হ্যাঁ");
    await voice.getByRole("button",{name:"নির্দেশ পাঠান"}).click();
    await expect(voice.getByText("সংরক্ষণ হয়েছে। Rice মজুতে এখন 25 kg আছে।")).toBeVisible({timeout:12000});
    await command.fill("sugar");
    await command.press("Enter");
    await expect(voice.getByText(/মজুতে ওই পণ্যটি খুঁজে পাইনি/)).toBeVisible();
    await voice.getByRole("button",{name:"Rice",exact:true}).click();
    await expect(voice.getByText("মজুতে Rice আছে 25 kg।")).toBeVisible();
    await command.fill("chaal koto ache?");
    await command.press("Enter");
    await expect(voice.getByText("মজুতে Rice আছে 25 kg।")).toHaveCount(2);
    await command.fill("आज दुकान में क्या बिका?");
    await command.press("Enter");
    await expect(voice.getByText(/आज की कुल बिक्री.*500.*Rice/)).toBeVisible({timeout:12000});
    for(const question of ["Ajk ki ki bikri hoyeche dokane", "আজকে দোকানে কি বিক্রি হচ্ছে বলবে?"]){
      await command.fill(question);
      await command.press("Enter");
      await expect(command).toHaveValue("");
    }
    await expect(voice.getByText(/আজকের মোট বিক্রি.*500.*Rice/)).toHaveCount(2);
    await page.evaluate(()=>{
      speechSynthesis.getVoices=()=>[];
      HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException("Autoplay blocked","NotAllowedError"));
    });
    let bengaliAudioRequested=false;
    await page.route("**/api/udyam/voice/respond",async route=>{
      bengaliAudioRequested=route.request().postDataJSON().language==="bn";
      await route.fulfill({status:200,contentType:"audio/mpeg",body:Buffer.from("test audio")});
    });
    await voice.locator(".audio-button").last().click();
    await expect(voice.locator("audio[controls]")).toBeVisible({timeout:12000});
    expect(bengaliAudioRequested).toBe(true);
    await page.unroute("**/api/udyam/voice/respond");
    await voice.getByRole("button",{name:"ডায়ালগ বন্ধ করুন"}).click();
    await page.getByRole("button",{name:"মজুত",exact:true}).click();
    await expect(page.getByRole("row").filter({hasText:"Rice"}).getByRole("cell",{name:"25 kg",exact:true})).toBeVisible({timeout:12000});
    await page.locator(".topbar select").selectOption("en");
    await page.getByRole("button",{name:"Add product"}).click();
    const addProduct=page.getByRole("dialog",{name:"Add product"});
    const productCommand=addProduct.getByRole("textbox",{name:"Business command"});
    for(const [value,reply] of [
      ["Lentils","How much stock are you starting with? Say the unit too."],
      ["20 kg","What do you pay per unit?"],
      ["একক প্রাইস হলো পঁচিশ কেজি।","কেনার দাম টাকায় বলুন, যেমন প্রতি কেজি ৫০ টাকা।"],
      ["পার কস্ট হলো পঁয়তাল্লিশ টাকা","প্রতি এককের বিক্রির দাম কত?"],
    ]){
      await productCommand.fill(value);
      await productCommand.press("Enter");
      await expect(addProduct.getByText(reply,{exact:true})).toBeVisible();
    }
    await productCommand.fill("সেলিং প্রাইস হলো ষাট টাকা");
    await productCommand.press("Enter");
    await expect(addProduct.locator(".action-summary")).toContainText("₹45");
    await expect(addProduct.locator(".action-summary")).toContainText("₹60");
    await expect(page.locator("table tr").filter({hasText:"Lentils"})).toHaveCount(0);
    await addProduct.getByRole("button",{name:"Edit details"}).click();
    await expect(addProduct.getByLabel("Selling price per unit (₹)")).toHaveValue("60");
    await addProduct.getByRole("button",{name:"Review entry"}).click();
    await addProduct.getByRole("button",{name:"Confirm and save"}).click();
    await expect(addProduct.getByText("Saved to your shop records.")).toBeVisible();
    await productCommand.fill("Show purchase history");
    await productCommand.press("Enter");
    await expect(addProduct.getByText("No purchases are recorded yet.")).toBeVisible();
    await productCommand.fill("Show the credit ledger");
    await productCommand.press("Enter");
    await expect(addProduct.getByText("Customers owe you ₹0. You owe suppliers ₹0.")).toBeVisible();
    await productCommand.fill("Sold 1 kg of Lentils in cash");
    await productCommand.press("Enter");
    await expect(addProduct.locator(".action-summary")).toContainText("₹60");
    await addProduct.getByRole("button",{name:"Cancel",exact:true}).click();
    await addProduct.getByRole("button",{name:"Close dialog"}).click();
    const lentils = page.getByRole("row").filter({hasText:"Lentils"});
    await expect(lentils.getByRole("cell",{name:"20 kg",exact:true})).toBeVisible();
    await lentils.getByRole("button",{name:"Edit product"}).click();
    const recordEditor=page.getByRole("dialog",{name:"Edit product"});
    await recordEditor.getByLabel("Selling price per unit (₹)").fill("65");
    await recordEditor.getByLabel("Note").fill("New supplier price list");
    await recordEditor.getByRole("button",{name:"Save changes"}).click();
    await expect(lentils).toContainText("₹65 / kg");
    await expect(lentils).toContainText("New supplier price list");
    await page.getByRole("link",{name:"UdyamVaani AI",exact:true}).click();
    await expect(page).toHaveURL(new URL("/",base).href);
    console.log("Supabase sign-in, Settings during gateway recovery, product form, Bengali sale, guided product entry, and persisted stock passed.");
  }
  console.log("Landing page, sign-in gate, separate read-only demo, voice command, simulation, and mobile inventory passed.");
} finally {
  await browser.close();
}

