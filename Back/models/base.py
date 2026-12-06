from typing import Any, Dict

from sqlalchemy.orm import DeclarativeBase


class SQLModel(DeclarativeBase):
    """Base class for the db.db table models."""

    def to_dict(self) -> Dict[str, Any]:
        """Convert model instance to a dictionary."""

        _dict: Dict[str, Any] = dict()
        for key in self.__mapper__.c.keys():
            _dict[key] = getattr(self, key)
        return _dict
