import {dataTypes, settings} from "../constants.mjs";
import ScrollTest            from "../tests/ScrollTest.mjs";
import ForienBaseModule      from "../utility/ForienBaseModule.mjs";
import Utility               from "../utility/Utility.mjs";

export default class Scrolls extends ForienBaseModule {
  templates = {
    magicScrolls: "partials/actor-sheet-wfrp4e-magic-scrolls.hbs",
    magicScrollsV2: "partials/actor-sheet-wfrp4e-magic-scrolls-v2.hbs",
  };

  /**
   * @inheritDoc
   */
  bindHooks() {
    Hooks.on("renderBaseWFRP4eActorSheet", this.#onRenderActorSheetV2.bind(this));
    Hooks.on("wfrp4e:constructInventory", this.#onWfrp4eConstructInventory.bind(this));
  }

  /**
   * Add Scrolls to appropriate Inventory categories
   *
   * @param {ActorSheetWFRP4e} sheet
   * @param {{}} categories
   * @param {{}} collapsed
   */
  #onWfrp4eConstructInventory(sheet, categories, collapsed) {
    const scrolls = sheet.actor.itemTypes[dataTypes.scroll];

    if (Utility.getSetting(settings.scrolls.ownCategory)) {
      categories.scrolls = {
        label: game.i18n.localize("Forien.Armoury.Scrolls.MagicScrolls"),
        items: scrolls,
        show: true,
        collapsed: collapsed?.scrolls,
        dataType: dataTypes.scroll,
      };
    } else {
      categories.booksAndDocuments.items.push(...scrolls);
    }
  }

  /**
   * Adds scrolls to Magic tab and registers Scroll-specific Event Listeners
   *
   * @param {BaseWFRP4eActorSheet} sheet
   * @param {HTMLElement} html
   * @param {{}} context
   * @param {{}} options
   *
   * @returns {Promise<void>}
   */
  async #onRenderActorSheetV2(sheet, html, context, options) {
    if (options.isFirstRender === true)
      html.addEventListener("click", event => this.#onSheetClick(event));

    const actor = sheet.actor;
    const scrolls = actor.itemTypes[dataTypes.scroll];
    const tabMagic = html.querySelector(".tab[data-tab=\"magic\"]");
    if (!tabMagic) return;

    const content = await foundry.applications.handlebars.renderTemplate(
      Utility.getTemplate(this.templates.magicScrollsV2),
      {
        scrolls,
        isOwner: sheet.document.isOwner,
        dataType: dataTypes.scroll,
      },
    );
    tabMagic.append(Utility.stringToHTMLElement(content));

    tabMagic.querySelectorAll(".scrolls .rollable").forEach(element => {
      element.addEventListener("mouseenter", ev => {
        let img = ev.target.matches("img") ? ev.target : ev.target.querySelector("img");
        if (img) {
          this._icon = img.src;
          img.src = "systems/wfrp4e/ui/buttons/d10.webp";
        }
      });
      element.addEventListener("mouseleave", ev => {
        let img = ev.target.matches("img") ? ev.target : ev.target.querySelector("img");
        if (img) {
          img.src = this._icon;
        }
      });
    });
  }

  /**
   * Item Summaries are created after the sheet is rendered, so clicks on their links are handled for the whole sheet
   *
   * @param {MouseEvent} event
   */
  #onSheetClick(event) {
    const link = event.target.closest(".scroll-spell-link");
    if (link)
      return this.#onScrollSpellLinkClick(link);

    const cast = event.target.closest(".scroll-spell-cast");
    if (cast)
      return this.#onScrollSpellCastClick(cast);
  }

  /**
   * When scroll is clicked to be used (for example by clicking on "Use Scroll" button), prepare the Test.
   *
   * @param {HTMLElement} element
   *
   * @returns {Promise<ScrollTest|null>}
   */
  async #onScrollSpellCastClick(element) {
    const scroll = await fromUuid(element.closest(".list-row")?.dataset.uuid);

    if (!scroll) return null;

    return scroll.system.prepareScrollTest();
  }

  /**
   * When Spell's tag is clicked, render the Spell's Sheet
   *
   * @param {HTMLElement} element
   */
  #onScrollSpellLinkClick(element) {
    fromUuid(element.dataset.uuid).then(item => item?.sheet.render(true));
  }

  /**
   * @inheritDoc
   */
  applyWfrp4eConfig() {
    foundry.utils.mergeObject(game.wfrp4e.rolls, {ScrollTest: ScrollTest});

    return {};
  }

  /**
   *
   * @returns {Promise<Application|*>}
   */
  async generateRandomScroll() {
    const loreTable = game.wfrp4e.tables.findTable("scroll", "lore");
    const cnTable = game.wfrp4e.tables.findTable("scroll", "cn");

    if (!loreTable || !cnTable)
      return Utility.notify(game.i18n.localize("Forien.Armoury.Scrolls.MacroNoTables"), {type: "warning"});

    const loreResult = (await loreTable.roll()).results[0];
    const match = loreResult?.description.match(/\{([a-zA-Z]+)}/);

    if (!match) return;
    const lore = match[1] ?? "";
    let lores = [lore.toLowerCase()];

    if (lores.includes("chaos magic"))
      lores = ["tzeentch", "nurgle", "slaanesh", "undivided"];

    const maxCNResult = (await cnTable.roll()).results[0];
    const maxCN = Number(maxCNResult?.description) || 0;

    const spells = await warhammer.utility.findAllItems(
      "spell",
      game.i18n.localize("Forien.Armoury.Macros.GenerateScrollLoading"),
    );
    const validSpells = [];

    for (const spell of spells) {
      if (spell.system.cn.value > maxCN) continue;
      if (
        !spell.system.hasLore(lores)
        && !(lores.includes("arcane") && !Utility.getSpellLores(spell).length)
      ) {
        continue;
      }

      validSpells.push(spell);
    }

    if (!validSpells.length)
      return Utility.notify(game.i18n.format("Forien.Armoury.Scrolls.MacroCantFind", {lore, maxCN}));

    const selectedSpell = validSpells[Math.floor(CONFIG.Dice.randomUniform() * validSpells.length)];
    const item = await Item.implementation.create({name: "Temporary Scroll Name", type: dataTypes.scroll});
    await item.update({"system.spellUuid": selectedSpell.uuid}, {skipAsk: true});

    setTimeout(() => item.sheet.render(true), 500);
  }
}
