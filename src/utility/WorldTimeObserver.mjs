import {constants}      from "../constants.mjs";
import {debug}          from "./Debug.mjs";
import ForienBaseModule from "./ForienBaseModule.mjs";
import Utility          from "./Utility.mjs";

export default class WorldTimeObserver extends ForienBaseModule {
  /**
   * @type {Map<string, {callback: function, args: {}, every: number, last: number}>}
   */
  #subscribers = new Map();

  /**
   *
   */
  bindHooks() {
    Hooks.on("updateWorldTime", this.#onWorldTimeUpdate.bind(this));
  }

  /**
   *
   * @param {number} time
   * @param {number} increment
   * @param {{}} _options
   *
   * @return {Promise<void>}
   */
  async #onWorldTimeUpdate(time, increment, _options) {
    for (let [id, subscriber] of this.#subscribers) {
      await this.#checkSubscriberTime(time, subscriber, id);
    }
  }

  /**
   *
   * @param {number} time
   * @param {{callback: function, args: {}, every: number, last: number}} subscriber
   * @param {string} subscriberId
   *
   * @return {Promise<void|false>}
   */
  async #checkSubscriberTime(time, subscriber, subscriberId) {
    // `last` is the last time the event should have happened, not necessarily current time.
    // e.g.: `last`:100, `time`:115, `every`:10. New `last` is 110, to trigger at 120, not 125.
    // Callback can unsubscribe the listener, which ends the loop.
    while (this.#subscribers.get(subscriberId) === subscriber && time - subscriber.last >= subscriber.every) {
      const eventTime = subscriber.last + subscriber.every;
      subscriber.last = eventTime;

      try {
        await subscriber.callback.call(this, subscriber.args, eventTime);
      } catch (error) {
        this.unsubscribe(subscriberId);

        return Utility.error(
          game.i18n.localize("Forien.Armoury.WorldTimeObserver.CallbackError"),
          {error, data: {subscriber, eventTime, error}},
        );
      }

      debug("[WorldTimeObserver] Handled event for a subscriber", {time, eventTime, subscriber});
    }
  }

  /**
   * Subscribes a new listener
   *
   * @param {function} callback
   * @param {{}} args
   * @param {number} every
   * @param {number} last
   *
   * @return {string|false} id of listener or false on fail
   */
  subscribe(callback, {args = {}, every = 60, last = 0} = {}) {
    if (!(callback instanceof Function))
      return Utility.notify(game.i18n.localize("Forien.Armoury.WorldTimeObserver.NotAFunction"), {type: "error"});

    if (!Number.isInteger(every) || every <= 0)
      return Utility.notify(
        game.i18n.format("Forien.Armoury.WorldTimeObserver.NotAnInteger", {arg: "every"}),
        {type: "error"},
      );

    if (!Number.isInteger(last))
      return Utility.notify(
        game.i18n.format("Forien.Armoury.WorldTimeObserver.NotAnInteger", {arg: "last"}),
        {type: "error"},
      );

    if (!(args instanceof Object))
      return Utility.notify(game.i18n.localize("Forien.Armoury.WorldTimeObserver.NotAnObject"), {type: "error"});

    let id;
    let count = 0;

    do {
      id = foundry.utils.randomID();
      count++;
    } while (this.#subscribers.has(id) === true && count < constants.loopLimit);

    // how is it possible? Shouldn't. But I'm not gonna risk it.
    if (count === constants.loopLimit) {
      Utility.notify(game.i18n.localize("Forien.Armoury.WorldTimeObserver.LoopError"), {
        type: "error",
        permanent: true,
        data: {observer: this.constructor.name, id, callback, args, every, last, attempts: count},
      });

      return false;
    }

    this.#subscribers.set(id, {
      callback,
      args,
      every,
      last,
    });

    debug("[WorldTimeObserver] Subscribed new listener", {
      observer: this.constructor.name,
      id,
      callback,
      args,
      every,
      last,
      attempts: count,
    });

    return id;
  }

  /**
   * Unsubscribes listener with a given id.
   *
   * @param {string} id
   *
   * @return {boolean}
   */
  unsubscribe(id) {
    const success = this.#subscribers.delete(id);
    debug(
      "[WorldTimeObserver] Unsubscribed listener with the specified id",
      {observer: this.constructor.name, id, success},
    );

    return success;
  }

  /**
   * Unsubscribes all listeners that share a callback.
   *
   * @param {function} callback
   *
   * @return {number}
   */
  unsubscribeBulk(callback) {
    let count = 0;
    this.#subscribers.forEach((value, key, map) => {
      if (value.callback === callback) {
        map.delete(key);
        count++;
      }
    });
    debug(
      "[WorldTimeObserver] Unsubscribed all listeners with the specified callback",
      {observer: this.constructor.name, callback, count},
    );

    return count;
  }

  /**
   * Unsubscribes all listeners.
   *
   * @return {number}
   */
  unsubscribeAll() {
    const count = this.#subscribers.size;
    this.#subscribers.clear();
    debug("[WorldTimeObserver] Unsubscribed all listeners", {observer: this.constructor.name, count});

    return count;
  }
}
