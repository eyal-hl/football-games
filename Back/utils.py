def format_number_ranges(numbers):
    ranges = []
    numbers.sort()
    start = end = numbers[0]

    for num in numbers[1:]:
        if num == end + 1:
            end = num
        else:
            if start == end:
                ranges.append(str(start))
            else:
                ranges.append(f"{start}-{end}")
            start = end = num

    # Add the last range
    if start == end:
        ranges.append(str(start))
    else:
        ranges.append(f"{start}-{end}")

    return ', '.join(ranges)


# Groups rows that have team_id and year (and optionally player_id, league_id) into one row per
# (team, player, League), with a readable `years` property such as "2010-2012, 2015".
def format_team_years(player_data, ascend=False):
    formatted_teams = {}
    for playing_year in player_data:
        key = (playing_year['team_id'], playing_year.get('player_id'), playing_year.get('league_id'))
        if key not in formatted_teams.keys():
            formatted_teams[key] = {'base': playing_year, 'years': [playing_year['year']]}
        else:
            formatted_teams[key]['years'].append(playing_year['year'])

    result = []
    for team in formatted_teams.values():
        team['base']['years'] = format_number_ranges(team['years'])
        result.append(team['base'])
    if ascend:
        result.reverse()

    return result
