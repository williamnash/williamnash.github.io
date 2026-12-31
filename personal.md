---
layout: page
title: Personal
permalink: /personal/
---

I live in the Boston area and spend as much time outside as I can, mostly rock climbing, snowboarding and hiking.

<div class="gallery">
{% assign photos = "franconia-notch.jpg:Franconia Notch, New Hampshire:tall|clouds-rest.jpg:Clouds Rest, Yosemite|ruby-lake.jpg:Ruby Lake, Sierra Nevada|bass-harbor.jpg:Bass Harbor Head Light, Maine|zion.jpg:Zion National Park, Utah:tall|chocorua.jpg:Mount Chocorua, New Hampshire|burned-forest.jpg:Burned forest, Yosemite" | split: "|" %}
{% for p in photos %}{% assign parts = p | split: ":" %}
  <figure{% if parts[2] %} class="{{ parts[2] }}"{% endif %}><img src="{{ '/images/small/' | append: parts[0] | relative_url }}" alt="{{ parts[1] }}" loading="lazy"><figcaption>{{ parts[1] }}</figcaption></figure>
{% endfor %}
</div>

## Travel

I've been lucky enough to travel much of the world, including more than two years living in Europe for my studies. I wrote up [a month-long trip around the world]({% post_url 2016-9-1-world-tour %}) and [a year in Geneva]({% post_url 2020-4-4-year-in-geneva %}).

<div class="gallery even">
{% assign photos = "vevey.jpeg:Vevey, Switzerland:tall|angkor-wat.jpg:Angkor Wat, Cambodia|grindelwald.jpeg:Grindelwald, Switzerland:tall|shanghai.jpg:The Bund, Shanghai" | split: "|" %}
{% for p in photos %}{% assign parts = p | split: ":" %}
  <figure{% if parts[2] %} class="{{ parts[2] }}"{% endif %}><img src="{{ '/images/small/' | append: parts[0] | relative_url }}" alt="{{ parts[1] }}" loading="lazy"><figcaption>{{ parts[1] }}</figcaption></figure>
{% endfor %}
</div>

## Magic: the Gathering

I'm a big fan of Magic and maintain a [Vintage Cube](https://cubecobra.com/cube/list/5f1de19a6ffa09102fca2040).

## Background

I'm from [Northampton](https://en.wikipedia.org/wiki/Northampton,_Massachusetts), Massachusetts, a town known for its food, music and colorful folk, and spent my youth building forts in the woods behind our house, playing with Lego, and injuring myself learning to skateboard.

I moved to Boston for school in 2010 and went abroad on the [Geneva Physics program](https://www.bu.edu/abroad/degree-program/geneva-physics/), which started my career in particle physics. In 2016 I moved to Los Angeles for graduate school, and research on the LHC took me back and forth to Geneva (which didn't take much convincing). In 2022 I came back to the Boston area to join Chloris.
