import ScrollTest from "../tests/ScrollTest.mjs";
import Utility    from "../utility/Utility.mjs";


export default class ScrollDialog extends CastDialog {
  testClass = ScrollTest;

  chatTemplate = Utility.getTemplate("chat-rolls/scroll-card.hbs");

  static async setupData(items, actor, context = {}, options = {}) {
    context.title ||= game.i18n.localize("Forien.Armoury.Scrolls.ScrollTest") + " - " + items.scroll.name;

    const dialogData = await super.setupData(items.spell, actor, context, options);

    const data = dialogData.data;
    data.scroll = items.scroll;

    return dialogData;
  }

  /**
   * @inheritDoc
   *
   * @returns {{}}
   * @protected
   */
  _getSubmissionData() {
    let data = super._getSubmissionData();

    data.item = this.data.spell;
    data.scroll = this.data.scroll;

    return data;
  }
}
