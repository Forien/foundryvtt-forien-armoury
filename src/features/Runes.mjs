import {constants, settings} from "../constants.mjs";
import {debug}               from "../utility/Debug.mjs";
import ForienBaseModule      from "../utility/ForienBaseModule.mjs";
import Utility               from "../utility/Utility.mjs";

export default class TemporaryRunes extends ForienBaseModule {
  /**
   * Binds hooks
   */
  bindHooks() {
    Hooks.on("updateActiveEffect", this.#onEffectUpdate.bind(this));
    Hooks.on("deleteActiveEffect", this.#onEffectDelete.bind(this));
  }

  /**
   * Whenever an Active Effect gets disabled, check if it's a Temporary Rune on an owned Item.
   * If yes, proceed to remove it.
   *
   * @param {ActiveEffect} effect
   * @param {{}} update
   * @param {{}} _options
   * @param {string} userId
   */
  #onEffectUpdate(effect, update, _options, userId) {
    if (userId !== game.user.id || update.disabled !== true) return;
    if (!this.#isRuneOnOwnedItem(effect)) return;

    debug("[TemporaryRunes] Temporary Rune has been disabled", {effect, update});
    this.processRemovingRune(effect).then(msg => {
      Utility.notify(msg, {permanent: true});
    });
  }

  /**
   * Active Effects are deleted when their duration ends. If it was a Temporary Rune on an owned Item, damage the Item.
   *
   * @param {ActiveEffect} effect
   * @param {{expired: boolean}} options
   * @param {string} userId
   */
  #onEffectDelete(effect, options, userId) {
    if (userId !== game.user.id || options.expired !== true) return;
    if (!this.#isRuneOnOwnedItem(effect)) return;

    debug("[TemporaryRunes] Temporary Rune has expired", {effect});
    this.processRemovedRune(effect).then(msg => {
      Utility.notify(msg, {permanent: true});
    });
  }

  /**
   * Returns true if provided Effect is a "Temporary Rune" embedded in an Item that belongs to an Actor
   *
   * @param {ActiveEffect} effect
   * @return {boolean}
   */
  #isRuneOnOwnedItem(effect) {
    return effect.parent instanceof Item && effect.parent.actor instanceof Actor && this.#isRuneTemporary(effect);
  }

  /**
   * Returns true if provided Effect is a "Temporary Rune", either by checking flags, or by matching name
   *
   * @param {ActiveEffect} effect
   * @return {boolean}
   */
  #isRuneTemporary(effect) {
    if (effect.flags[constants.moduleId]?.isTemporary === true)
      return true;

    // fallback to checking name
    let effectName = effect.name.toLowerCase();
    let runeOf = game.i18n.localize("Forien.Armoury.Runes.effectNameIncludes.RuneOf");
    let temporary = game.i18n.localize("Forien.Armoury.Runes.effectNameIncludes.Temporary");

    return effectName.includes(runeOf) && effectName.includes(temporary);
  }

  /**
   * Removes the Rune from the Item and returns the notification string
   *
   * @param {ActiveEffect} effect
   * @return {Promise<string>}
   */
  async processRemovingRune(effect) {
    await effect.delete();
    debug("[TemporaryRunes] Deleted ActiveEffect from Item", {item: effect.parent, effect});

    return await this.processRemovedRune(effect);
  }

  /**
   * Damages the Item from which the Rune has been removed and returns the notification string
   *
   * @param {ActiveEffect} effect
   * @return {Promise<string>}
   */
  async processRemovedRune(effect) {
    const item = effect.parent;
    const actor = item.actor;

    let itemDamaged = "";
    if (game.settings.get(constants.moduleId, settings.runes.enableDamage)) {
      itemDamaged = await this.damageFromRune(item, actor);
      debug("[TemporaryRunes] Item damaged because of dissipated Rune", {actor, item, message: itemDamaged});
    } else {
      debug("[TemporaryRunes] Item Damage from dissipating Runes is disabled");
    }

    let msg = game.i18n.format("Forien.Armoury.Runes.RemovedEffectTemporaryRuneDisabled", {
      effectName: effect.name,
      actorName: actor.name,
      itemName: item.name,
    });

    return `${msg} ${itemDamaged}`;
  }

  /**
   * Process receiving Damage from destroyed Rune, depending on Item's type
   *
   * @param {ItemWFRP4e} item
   * @param {ActorWFRP4e} actor
   *
   * @returns {Promise<string>}
   */
  async damageFromRune(item, actor) {
    switch (item.type) {
      case "weapon":
        return await this.damageWeapon(item, actor);
      case "armour":
        return await this.damageArmour(item, actor);
      default:
        return await this.damageTrapping(item, actor);
    }
  }

  /**
   * Process receiving Damage from destroyed Rune on a Weapon
   *
   * @param {ItemWFRP4e} item
   * @param {ActorWFRP4e} actor
   *
   * @returns {Promise<string>}
   */
  async damageWeapon(item, actor) {
    let itemDamaged = "";

    let regex = /\d{1,3}/gm;
    let maxDamage = Number(regex.exec(item.damage.value)?.[0] || 0) + Number(item.properties.qualities.durable?.value
                    || 0) || 999;
    let damage = Math.min(maxDamage, item.damageToItem.value + 1);
    let update = {_id: item.id, "system.damageToItem.value": damage};

    itemDamaged += game.i18n.localize("Forien.Armoury.Runes.Weapon");
    itemDamaged += ` ${game.i18n.localize("Forien.Armoury.Runes.Received1Damage")}`;

    if (maxDamage === damage) {
      update["system.equipped.value"] = false;
      update.name = this.#getDamagedName(item);
      itemDamaged += ` ${game.i18n.localize("Forien.Armoury.Runes.AndGotUnequipped")}`;
      itemDamaged += ` (${game.i18n.localize("Forien.Armoury.Runes.ItsNowImprovisedWeapon")})`;
    }

    itemDamaged += ".";
    await actor.updateEmbeddedDocuments("Item", [update]);

    return itemDamaged;
  }

  /**
   * Process receiving Damage from destroyed Rune on an Armour
   *
   * @param {ItemWFRP4e} item
   * @param {ActorWFRP4e} actor
   *
   * @returns {Promise<string>}
   */
  async damageArmour(item, actor) {
    let itemDamaged = "";

    let durable = item.properties.qualities.durable;
    let armour = item.toObject().system;
    let locations = Object.keys(armour.AP).filter(key => armour.AP[key] > 0 && armour.AP[key] > armour.APdamage[key]);

    if (locations.length === 0) {
      return `${game.i18n.localize("Forien.Armoury.Runes.ArmourCouldNotBeDamagedMore")}.`;
    }

    let location = locations[Math.floor(Math.random() * locations.length)];
    let damage = Math.min(armour.AP[location] + (Number(durable?.value) || 0), armour.APdamage[location] + 1);

    let locationName = game.i18n.localize(`WFRP4E.Locations.${location}`);
    itemDamaged =
      `${game.i18n.format("Forien.Armoury.Runes.ArmourReceived1DamageOnLocation", {locationName: locationName})}.`;

    await actor.updateEmbeddedDocuments("Item", [{_id: item.id, [`system.APdamage.${location}`]: damage}]);

    return itemDamaged;
  }


  /**
   * Process receiving Damage from destroyed Rune on a Trapping
   *
   * @param {ItemWFRP4e} item
   * @param {ActorWFRP4e} actor
   *
   * @returns {Promise<string>}
   */
  async damageTrapping(item, actor) {
    let itemDamaged = "";

    let update = {_id: item.id};
    let maxDamage = Number(item.properties?.qualities.durable?.value || 0);
    let damage = item.damageToItem?.value ?? 0;

    if (maxDamage > damage) {
      damage += 1;
      update["system.damageToItem.value"] = damage;

      itemDamaged += game.i18n.localize("Forien.Armoury.Runes.Item");
      itemDamaged += ` ${game.i18n.localize("Forien.Armoury.Runes.Received1Damage")}`;
    } else {
      itemDamaged += game.i18n.localize("Forien.Armoury.Runes.ItemGotDamaged");
    }

    if (damage >= maxDamage) {
      update.name = this.#getDamagedName(item);

      if (item.isEquipped) {
        update["system.equipped.value"] = false;
        itemDamaged += ` ${game.i18n.localize("Forien.Armoury.Runes.AndGotUnequipped")}`;
      }
    }

    itemDamaged += ".";
    await actor.updateEmbeddedDocuments("Item", [update]);

    return itemDamaged;
  }

  /**
   * Returns name of the Item with a "(damaged)" suffix
   *
   * @param {ItemWFRP4e} item
   *
   * @returns {string}
   */
  #getDamagedName(item) {
    const suffix = ` (${game.i18n.localize("Forien.Armoury.Runes.ItemDamagedInName")})`;

    return item.name.endsWith(suffix) ? item.name : item.name + suffix;
  }
}
