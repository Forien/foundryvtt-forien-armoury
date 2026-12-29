import {debug}          from "../utility/Debug.mjs";
import ForienBaseModule from "../utility/ForienBaseModule.mjs";
import Utility          from "../utility/Utility.mjs";

export default class CheckCareers extends ForienBaseModule {
  templates = {
    checkCareer: "check-career.hbs",
  };

  /**
   * Performs Career Check for player characters (if GM) or for own assigned character (if Player)
   *
   * @param {boolean} onlyOnline should check careers only for characters of online users?
   */
  checkPlayersCareers(onlyOnline = true) {
    let characters = [];

    if (game.user.isGM) {
      let users = game.users.filter(u => u.isGM === false);
      if (onlyOnline) {
        users = users.filter(u => u.active === true);
      }
      characters = [...new Set(users.map(u => u.character).filter(c => c))];
      debug("[CheckCareers] Checking player characters' careers as GM", {onlyOnline, characters});

      if (!characters.length)
        return Utility.notify(
          game.i18n.localize("Forien.Armoury.CheckCareer.NoPlayerCharacters"),
          {type: "warning"},
        );

      this.checkCareers(characters);
    } else {
      this.checkMyCareer();
    }
  }

  /**
   * Permorms Career Check for assigned character only
   */
  checkMyCareer() {
    debug("[CheckCareers] Checking my character's career", {character: game.user.character});

    if (!game.user.character)
      return Utility.notify(game.i18n.localize("Forien.Armoury.CheckCareer.NoCharacter"), {type: "warning"});

    this.checkCareer(game.user.character);
  }

  /**
   * Performs Career Check for all provided actors
   *
   * @param {ActorWFRP4e[]} actors Actors for whom to perform career checks
   */
  checkCareers(actors = []) {
    actors.forEach(actor => this.checkCareer(actor));
  }

  /**
   * Checks career completion progress for provided Character and output results to Chat
   *
   * @param {ActorWFRP4e} character Character to perform a Career Check for
   */
  checkCareer(character) {
    if (!(character instanceof ActorWFRP4e) || character.type !== "character")
      return Utility.notify(
        game.i18n.format("Forien.Armoury.CheckCareer.NotACharacter", {character: character?.name}),
        {type: "warning"},
      );

    let currentCareer = character.currentCareer;
    if (!currentCareer)
      return Utility.notify(
        game.i18n.format("Forien.Armoury.CheckCareer.NoCurrentCareer", {character: character.name}),
        {type: "warning"},
      );

    let careerLevel = currentCareer.level.value;
    let requiredAdvances = careerLevel * 5;

    if (currentCareer.complete.value === true)
      return Utility.notify(game.i18n.format("Forien.Armoury.CheckCareer.CareerCompleted", {
        character: character.name,
        career: currentCareer.name,
      }));

    const characteristics = this.#checkCharacteristics(character, currentCareer, requiredAdvances);
    const talents = this.#checkTalents(character, currentCareer);
    const skills = this.#checkSkills(character, currentCareer, requiredAdvances);
    const owners = this.#getOwners(character);

    let conclusion = characteristics.done >= characteristics.total && skills.done >= 8 && talents.done >= 1;
    let conclusionPotential = skills.potentialCount > 0 || talents.potentialCount > 0;

    debug("[CheckCareers] Character's Career checked", {
      character,
      currentCareer,
      requiredAdvances,
      characteristics,
      talents,
      skills,
      owners,
      conclusion,
      conclusionPotential,
    });

    const templateData = {
      character: character.name,
      exp: character.system.details.experience.current,
      hasExp: character.system.details.experience.current >= 25,
      currentCareer: currentCareer.name,
      requiredAdvances,
      careerLevel,
      characteristics,
      skills,
      talents,
      conclusion,
      conclusionPotential,
    };

    foundry.applications.handlebars.renderTemplate(Utility.getTemplate(this.templates.checkCareer), templateData).then(
      content => {
        ChatMessage.create({
          speaker: ChatMessage.getSpeakerActor(character),
          user: game.user._id,
          whisper: owners,
          content: content,
        });
      }
    );
  }

  /**
   * Returns an array containing id of every player that owns a character (if GM) or every GM (if Player).
   * If there are none, returns id of the current user, as an empty array would make the message public.
   *
   * @param {ActorWFRP4e} character
   * @return {string[]}
   */
  #getOwners(character) {
    const owners = game.user.isGM
      ? game.users.filter(u => !u.isGM && character.testUserPermission(u, "OWNER"))
      : game.users.filter(u => u.isGM);

    return owners.length ? owners.map(u => u.id) : [game.user.id];
  }

  /**
   * Checks Actor for every Skill specified in the career and counts how many have required number of advances
   *
   * @param {ActorWFRP4e} character
   * @param {ItemWFRP4e} currentCareer
   * @param {number} requiredAdvances
   * @return {{hasPotential: boolean, potentialCount: number, done: number, potential: string}}
   */
  #checkSkills(character, currentCareer, requiredAdvances) {
    let done = 0;
    let potentialSkills = [];

    character.itemTypes.skill.forEach(skill => {
      if (skill.advances.value < requiredAdvances) return;
      if (currentCareer.skills.includes(skill.name))
        done++;
      else if (skill.advances.indicator)
        potentialSkills.push(skill.name);
    });

    return {
      done,
      hasPotential: potentialSkills.length > 0,
      potentialCount: potentialSkills.length,
      potential: potentialSkills.toString(),
    };
  }

  /**
   * Checks Actor for every Talent specified in the career and counts how many have been purchased
   *
   * @param {ActorWFRP4e} character
   * @param {ItemWFRP4e} currentCareer
   * @return {{hasPotential: boolean, potentialCount: number, done: number, potential: string}}
   */
  #checkTalents(character, currentCareer) {
    let done = 0;
    let potentialTalents = [];

    character.itemTypes.talent.forEach(talent => {
      if (currentCareer.talents.includes(talent.name))
        done++;
      else if (talent.advances.indicator)
        potentialTalents.push(talent.name);
    });

    return {
      done,
      hasPotential: potentialTalents.length > 0,
      potentialCount: potentialTalents.length,
      potential: potentialTalents.toString(),
    };
  }

  /**
   * Checks Actor for every Characteristic specified in the career and counts how many have required number of advances
   *
   * @param {ActorWFRP4e} character
   * @param {ItemWFRP4e} currentCareer
   * @param {number} requiredAdvances
   * @return {{total: number, done: number}}
   */
  #checkCharacteristics(character, currentCareer, requiredAdvances) {
    let done = 0;
    let total = 0;

    for (const characteristic in currentCareer.characteristics) {
      if (!currentCareer.characteristics[characteristic]) continue;

      const advances = character.characteristics[characteristic].advances;
      if (advances >= requiredAdvances)
        done++;
      total++;
    }

    return {done, total};
  }
}
